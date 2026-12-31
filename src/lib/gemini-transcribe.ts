import { setMaxListeners } from "events";
import axios from "axios";
import {
  getAllActiveKeys,
  parseGoogleRetryDelay,
  reportKeyExhausted,
  reportKeyRateLimit,
  reportKeySuccess,
  type KeyPoolSelection,
} from "./key-pool";
import { splitSpeechAudio, type SpeechChunk } from "./audio-slicer";
import { prisma } from "./prisma";
import { addMeetingLog } from "./pipeline-logger";
import {
  registerMeetingAbortController,
  unregisterMeetingAbortController,
} from "./cancellation-manager";
import {
  buildTranscriptEntries,
  parseTranscriptionResponse,
  stitchChunks,
  type SpeechUnit,
  type TranscriptEntry,
} from "./transcript-stitcher";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

/**
 * Tried in turn, so the second covers overload on the first. Google does not support the
 * older one with a dictionary and speaker labels at the same time.
 */
const SPEECH_MODELS = [
  { name: "gemini-transcribe-1", readsDictionary: true },
  { name: "gemini-3.5-transcribe", readsDictionary: false },
];

/**
 * Requests with speaker labels may be up to 15 minutes long, but labels get less reliable
 * towards the end of long chunks. Five minutes gave the best labels in testing.
 */
const CHUNK_OPTIONS = { targetSeconds: 300, overlapSeconds: 30, maxSingleSeconds: 420 };

const MAX_PARALLEL_CHUNKS = 16;
const MAX_CHUNKS_PER_KEY = 8;

/** Failures (overload, network, bad responses) before a chunk gives up. */
const MAX_ATTEMPTS = 8;
/** Longest total time a chunk waits for a rate-limited key to free up. */
const MAX_KEY_WAIT_MS = 4 * 60_000;
const REQUEST_TIMEOUT_MS = 180_000;

/** Pure background noise can yield a single stray word a few hundredths of a second long. */
const MIN_SPEECH_SECONDS = 0.2;
/** A transcript ending this long before its chunk does is requested once more. */
const SUSPICIOUS_GAP_SECONDS = 90;

/**
 * Downloads audio file into a Buffer from Google Drive or direct URL
 */
async function downloadAudioBuffer(audioUrl: string, meetingId?: string): Promise<Buffer> {
  if (meetingId) {
    addMeetingLog(meetingId, "storage", "GDRIVE", `Downloading audio stream from ${audioUrl.slice(0, 50)}...`);
  }
  console.log(`[GEMINI TRANSCRIPTION] Downloading audio from ${audioUrl.slice(0, 45)}...`);

  if (audioUrl.includes("drive.google.com")) {
    const { downloadGoogleDriveFile } = await import("./gdrive");
    const buffer = await downloadGoogleDriveFile(audioUrl);
    const sample = buffer.subarray(0, 64).toString("utf8").toLowerCase();
    if (sample.includes("<!doctype html") || sample.includes("<html")) {
      throw new Error("Google Drive download returned an HTML error page. Please connect Google Drive again in Settings.");
    }
    if (meetingId) {
      addMeetingLog(meetingId, "success", "GDRIVE", `Audio downloaded successfully (${(buffer.byteLength / (1024 * 1024)).toFixed(1)} MB).`);
    }
    return buffer;
  }

  const res = await axios.get(audioUrl, {
    responseType: "arraybuffer",
    timeout: 600000, // 10 minutes timeout for large audio downloads
  });

  const buffer = Buffer.from(res.data);
  const sample = buffer.subarray(0, 64).toString("utf8").toLowerCase();
  if (sample.includes("<!doctype html") || sample.includes("<html")) {
    throw new Error("Audio download returned an HTML error page instead of media content.");
  }
  if (meetingId) {
    addMeetingLog(meetingId, "success", "STORAGE", `Audio downloaded successfully (${(buffer.byteLength / (1024 * 1024)).toFixed(1)} MB).`);
  }
  return buffer;
}

class GeminiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "GeminiRequestError";
  }
}

async function requestTranscription(
  model: (typeof SPEECH_MODELS)[number],
  chunk: SpeechChunk,
  dictionary: string[],
  apiKey: string,
  signal: AbortSignal
): Promise<SpeechUnit[]> {
  const res = await axios.post(
    `${API_BASE}/interactions`,
    {
      model: model.name,
      input: [{ type: "audio", data: chunk.buffer.toString("base64"), mime_type: "audio/mp3" }],
      generation_config: {
        transcription_config: {
          mode: {
            type: "verbatim",
            diarization_mode: "speaker",
            timestamp_granularities: ["word"],
          },
          ...(model.readsDictionary && dictionary.length > 0 && { custom_vocabulary: dictionary }),
        },
      },
    },
    {
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      timeout: REQUEST_TIMEOUT_MS,
      maxBodyLength: Infinity,
      validateStatus: () => true,
      signal,
    }
  );
  if (res.status !== 200) {
    const detail = JSON.stringify(res.data?.error ?? res.data ?? "").slice(0, 600);
    throw new GeminiRequestError(`Gemini returned HTTP ${res.status}: ${detail}`, res.status);
  }

  const units = parseTranscriptionResponse(res.data);
  const speechSeconds = units.reduce((sum, u) => sum + (u.end - u.start), 0);
  return speechSeconds < MIN_SPEECH_SECONDS ? [] : units;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Transcribes one chunk. Every retry moves on to another key, and both the number of
 * failures and the time spent waiting for rate limits are capped.
 */
async function transcribeChunk(
  chunk: SpeechChunk,
  dictionary: string[],
  label: string,
  signal: AbortSignal,
  meetingId: string
): Promise<SpeechUnit[]> {
  let failures = 0;
  let waitedMs = 0;
  let turn = chunk.index;
  let partial: SpeechUnit[] | null = null;

  const pickKey = async (): Promise<KeyPoolSelection> => {
    for (;;) {
      signal.throwIfAborted();
      const keys = await getAllActiveKeys("GEMINI");
      // Chunks start on different keys, so parallel requests do not all hit the same limit.
      if (keys.length > 0) return keys[turn++ % keys.length];
      if (waitedMs >= MAX_KEY_WAIT_MS) {
        throw new Error("No Gemini API key became available. Add a key or try again in a few minutes.");
      }
      if (waitedMs === 0) {
        addMeetingLog(meetingId, "info", "KEY_POOL", `${label} -> All Gemini keys are cooling down. Waiting...`);
      }
      await sleep(5_000, signal);
      waitedMs += 5_000;
    }
  };

  for (;;) {
    const key = await pickKey();
    const model = SPEECH_MODELS[failures % SPEECH_MODELS.length];

    try {
      const units = await requestTranscription(model, chunk, dictionary, key.key, signal);
      await reportKeySuccess(key.id);

      const lastEnd = (list: SpeechUnit[]) => list[list.length - 1]?.end ?? 0;
      const endsEarly = units.length > 0 && chunk.durationSeconds - lastEnd(units) > SUSPICIOUS_GAP_SECONDS;
      if (endsEarly && partial === null) {
        // Either a long silence or a cut-off response. Ask once more and keep the fuller one.
        addMeetingLog(meetingId, "info", "GEMINI", `${label} -> Transcript ends early. Checking once more...`);
        partial = units;
        continue;
      }
      return partial && lastEnd(partial) > lastEnd(units) ? partial : units;
    } catch (error: any) {
      signal.throwIfAborted();
      const status = error instanceof GeminiRequestError ? error.status : 0;
      const isInvalidKey =
        status === 401 || status === 402 || status === 403 || (status === 400 && /api key/i.test(error.message));

      if (status === 429) {
        await reportKeyRateLimit(key.id, parseGoogleRetryDelay(error.message), error.message);
        addMeetingLog(meetingId, "warning", "KEY_FAILOVER", `${label} -> Key hit its rate limit. Trying another key...`);
        continue;
      }
      if (isInvalidKey) {
        await reportKeyExhausted(key.id, error.message);
        addMeetingLog(meetingId, "error", "KEY_EXHAUSTED", `${label} -> Key was rejected. Trying another key...`);
        continue;
      }

      if (partial) return partial;
      failures++;
      console.warn(`[GEMINI TRANSCRIBE] ${label} failed on ${model.name} (${failures}/${MAX_ATTEMPTS}): ${error.message}`);
      if (failures >= MAX_ATTEMPTS) {
        throw new Error(`${label} could not be transcribed: ${error.message}`);
      }
      addMeetingLog(meetingId, "warning", "GEMINI", `${label} -> ${model.name} is unavailable. Retrying...`);
      // Growing, randomized pauses keep parallel chunks from retrying at the same moment.
      await sleep(Math.min(8_000, 500 * 2 ** failures) * (0.5 + Math.random() / 2), signal);
    }
  }
}

/**
 * Transcribes a recording with Gemini: one FFmpeg pass splits it into overlapping chunks,
 * the chunks are transcribed in parallel, and the overlaps line up speakers between them.
 * The dictionary has names and special words whose spelling the AI should prefer.
 * Returns null when the user cancelled, and an empty list when nobody speaks.
 */
export async function transcribeMeetingWithGemini(
  meetingId: string,
  audioUrl: string,
  { numSpeakers, dictionary }: { numSpeakers?: number; dictionary: string[] }
): Promise<TranscriptEntry[] | null> {
  const controller = registerMeetingAbortController(meetingId);
  const { signal } = controller;
  setMaxListeners(MAX_PARALLEL_CHUNKS * 2, signal); // Every parallel request listens for cancellation
  const startedAt = Date.now();
  const elapsed = () => `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;

  const setProgress = (progressMessage: string) =>
    prisma.meeting.update({ where: { id: meetingId }, data: { progressMessage } }).catch(() => {});

  try {
    const media = await downloadAudioBuffer(audioUrl, meetingId);
    signal.throwIfAborted();
    addMeetingLog(meetingId, "audio", "SLICER", `Download finished at ${elapsed()}. Preparing speech audio...`);
    await setProgress("Preparing speech audio...");

    const { chunks, totalSeconds } = await splitSpeechAudio(media, CHUNK_OPTIONS, signal);
    const keys = await getAllActiveKeys("GEMINI");
    const concurrency = Math.min(
      chunks.length,
      MAX_PARALLEL_CHUNKS,
      Math.max(1, keys.length) * MAX_CHUNKS_PER_KEY
    );
    addMeetingLog(
      meetingId,
      "ai",
      "GEMINI",
      `Audio ready at ${elapsed()}: ${Math.round(totalSeconds / 60)} min in ${chunks.length} chunk(s), ${concurrency} in parallel.`
    );
    if (dictionary.length > 0) {
      addMeetingLog(meetingId, "info", "GEMINI", `Using ${dictionary.length} word(s) from your dictionary.`);
    }
    await setProgress(`Transcribing audio (0/${chunks.length} parts complete)...`);

    const results: SpeechUnit[][] = new Array(chunks.length);
    let nextIndex = 0;
    let completed = 0;

    const runWorker = async () => {
      while (nextIndex < chunks.length) {
        const chunk = chunks[nextIndex++];
        const label = `Part ${chunk.index + 1}/${chunks.length}`;
        results[chunk.index] = await transcribeChunk(chunk, dictionary, label, signal, meetingId);
        completed++;
        addMeetingLog(meetingId, "success", "GEMINI", `${label} -> Transcribed at ${elapsed()} (${completed}/${chunks.length}).`);
        await setProgress(`Transcribing audio (${completed}/${chunks.length} parts complete)...`);
      }
    };
    await Promise.all(Array.from({ length: concurrency }, runWorker));
    signal.throwIfAborted();

    const units = stitchChunks(
      chunks.map((chunk) => ({ ...chunk, units: results[chunk.index] })),
      numSpeakers
    );
    const entries = buildTranscriptEntries(units);
    addMeetingLog(meetingId, "success", "STITCHER", `Transcript assembled at ${elapsed()} with ${entries.length} segments.`);
    return entries;
  } catch (error) {
    if (signal.aborted) return null;
    // One lost chunk fails the job, so stop the others from using up more quota.
    controller.abort();
    throw error;
  } finally {
    unregisterMeetingAbortController(meetingId);
  }
}
