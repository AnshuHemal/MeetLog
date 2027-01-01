import { setMaxListeners } from "events";
import axios from "axios";
import {
  countReadyKeys,
  isKeyProblem,
  parseGoogleRetryDelay,
  rejectKey,
  requireApiKeys,
  restKey,
  takeKey,
  type ApiKey,
} from "./api-keys";
import { evenOutVoices, planSpeechChunks, splitSpeechAudio } from "./audio-slicer";
import { findParticipants, getYouTubeVideoSeconds, hasGap, transcribeYouTubeSection, YOUTUBE_MODELS } from "./gemini-youtube";
import { prisma } from "./prisma";
import { downloadRecording } from "./recording-files";
import { addMeetingLog } from "./pipeline-logger";
import {
  registerMeetingAbortController,
  unregisterMeetingAbortController,
} from "./cancellation-manager";
import {
  buildEntriesOfTracks,
  buildTranscriptEntries,
  parseTranscriptionResponse,
  stitchChunks,
  type SpeechUnit,
  type TranscriptEntry,
} from "./transcript-stitcher";
import { addMissingWords, removeEcho } from "./transcript-words";
import { GeminiRequestError, PermanentError } from "./transcription-errors";
import { getYouTubeVideoId } from "./youtube";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

const SPEECH_MODEL = { name: "gemini-transcribe-1", readsDictionary: true };
/**
 * For when the first one does not answer for a long time. It wrote a quarter fewer words of a real
 * meeting, and Google does not support it with a dictionary and speaker labels at the same time.
 */
const LAST_RESORT_MODEL = { name: "gemini-3.5-transcribe", readsDictionary: false };
const SPEECH_MODELS = [SPEECH_MODEL, LAST_RESORT_MODEL];
/** By the number of failures. */
const SPEECH_MODEL_TURNS = [...Array<string>(5).fill(SPEECH_MODEL.name), LAST_RESORT_MODEL.name, SPEECH_MODEL.name, LAST_RESORT_MODEL.name];

/**
 * Requests with speaker labels may be up to 15 minutes long, but labels get less reliable
 * towards the end of long chunks. Five minutes gave the best labels in testing.
 */
const CHUNK_OPTIONS = { targetSeconds: 300, overlapSeconds: 30, maxSingleSeconds: 420 };

const MAX_PARALLEL_CHUNKS = 16;
const MAX_CHUNKS_PER_KEY = 8;

/** Failures (overload, network, bad responses) before a part gives up. */
const MAX_ATTEMPTS = 8;
/** Longest total time a part waits for a rate-limited key to free up. */
const MAX_KEY_WAIT_MS = 4 * 60_000;
const REQUEST_TIMEOUT_MS = 180_000;

/** Pure background noise can yield a single stray word a few hundredths of a second long. */
const MIN_SPEECH_SECONDS = 0.2;
/** A transcript ending this long before its part does is requested once more. */
const SUSPICIOUS_GAP_SECONDS = 90;
/**
 * Every request misses some words, and not always the same ones. Once all parts are there, they are
 * listened to again with even voices, for as long as the meeting does not have to wait much for it.
 */
const SECOND_LOOK_UNTIL_MS = 150_000;

async function loadRecording(audioUrl: string, meetingId: string): Promise<Buffer> {
  addMeetingLog(meetingId, "storage", "STORAGE", "Loading the recording...");
  const recording = await downloadRecording(audioUrl);
  addMeetingLog(meetingId, "success", "STORAGE", `Recording loaded (${(recording.byteLength / (1024 * 1024)).toFixed(1)} MB).`);
  return recording;
}

/** A piece of a recording that is transcribed with one request. */
interface SpeechPart {
  index: number;
  startSeconds: number;
  durationSeconds: number;
}

/** A recording that is ready to be transcribed, wherever it comes from. */
interface SpeechSource {
  parts: SpeechPart[];
  totalSeconds: number;
  /** Which one is asked after how many failures. Begins anew at the end. */
  models: string[];
  /** True when another model is better than waiting for the preferred one. */
  isAnyModelFine: boolean;
  /** True when something seems to be missing. It can also be a long silence, so the part is only asked for again a few times. */
  isIncomplete: (units: SpeechUnit[], part: SpeechPart) => boolean;
  maxSecondLooks: number;
  transcribe: (part: SpeechPart, model: string, apiKey: string, signal: AbortSignal) => Promise<SpeechUnit[]>;
  /** Another way to listen to a part, to find words that were missed. */
  listenAgain?: (part: SpeechPart, apiKey: string, signal: AbortSignal) => Promise<SpeechUnit[]>;
  /** True when everybody has a track of their own, so there is no doubt about who said what. */
  knowsSpeakers?: boolean;
  /** Puts the parts together, in their order. */
  assemble: (results: SpeechUnit[][], numSpeakers?: number) => TranscriptEntry[];
}

const assembleParts = (parts: SpeechPart[], results: SpeechUnit[][], numSpeakers?: number) =>
  buildTranscriptEntries(stitchChunks(parts.map((part) => ({ ...part, units: results[part.index] })), numSpeakers));

/** A file is cut into pieces of speech audio, which are sent along with the requests. */
async function openRecording(audioUrl: string, meetingId: string, dictionary: string[], signal: AbortSignal): Promise<SpeechSource> {
  const media = await loadRecording(audioUrl, meetingId);
  signal.throwIfAborted();
  const { tracks, totalSeconds, loudness } = await splitSpeechAudio(media, CHUNK_OPTIONS, signal);
  const chunks = tracks.flat();
  const parts = chunks.map(({ startSeconds, durationSeconds }, index) => ({ index, startSeconds, durationSeconds }));
  const ask = (model: typeof SPEECH_MODEL, audio: Buffer, apiKey: string, abort: AbortSignal) => requestTranscription(model, audio, dictionary, apiKey, abort);

  const source: SpeechSource = {
    parts,
    totalSeconds,
    models: SPEECH_MODEL_TURNS,
    isAnyModelFine: false,
    isIncomplete: (units, { durationSeconds }) => units.length > 0 && durationSeconds - units[units.length - 1].end > SUSPICIOUS_GAP_SECONDS,
    maxSecondLooks: 1,
    transcribe: ({ index }, model, apiKey, abort) => ask(SPEECH_MODELS.find(({ name }) => name === model)!, chunks[index].buffer, apiKey, abort),
    assemble: (results, numSpeakers) => assembleParts(parts, results, numSpeakers),
  };
  if (!loudness) {
    return { ...source, listenAgain: async ({ index }, apiKey, abort) => ask(SPEECH_MODEL, await evenOutVoices(chunks[index].buffer, abort), apiKey, abort) };
  }

  addMeetingLog(meetingId, "info", "AUDIO", "Two sides are recorded separately. Transcribing each one on its own...");
  const windows = tracks[0].length;
  return {
    ...source,
    knowsSpeakers: true,
    assemble: (results) => {
      const sides: [SpeechUnit[][], SpeechUnit[][]] = [[], []];
      for (let window = 0; window < windows; window++) {
        const { startSeconds } = parts[window];
        const shifted = loudness.map((loudnessAt) => (start: number, end: number) => loudnessAt(start + startSeconds, end + startSeconds)) as typeof loudness;
        const cleaned = removeEcho([results[window], results[windows + window]], shifted);
        sides.forEach((side, track) => side.push(cleaned[track]));
      }
      return buildEntriesOfTracks(sides.map((side) => stitchChunks(side.map((units, window) => ({ ...parts[window], units })))));
    },
  };
}

/** A video on YouTube stays there. Gemini opens it by its link, one section for each request. */
async function openYouTubeVideo(videoId: string, meetingId: string, dictionary: string[]): Promise<SpeechSource> {
  addMeetingLog(meetingId, "info", "YOUTUBE", "Google Gemini reads the video directly from YouTube.");
  const totalSeconds = await getYouTubeVideoSeconds(videoId);
  const parts = planSpeechChunks(totalSeconds, CHUNK_OPTIONS).map((part, index) => ({ ...part, index }));
  const participants = parts.length > 1 ? await findParticipants(videoId, totalSeconds) : [];
  return {
    parts,
    totalSeconds,
    assemble: (results, numSpeakers) => assembleParts(parts, results, numSpeakers),
    models: YOUTUBE_MODELS,
    isAnyModelFine: true,
    isIncomplete: (units, { durationSeconds }) => hasGap(units, durationSeconds),
    maxSecondLooks: 2,
    transcribe: (part, model, apiKey, abort) => transcribeYouTubeSection(videoId, part, model, { dictionary, participants }, apiKey, abort),
  };
}

async function requestTranscription(
  model: (typeof SPEECH_MODELS)[number],
  audio: Buffer,
  dictionary: string[],
  apiKey: string,
  signal: AbortSignal
): Promise<SpeechUnit[]> {
  const res = await axios.post(
    `${API_BASE}/interactions`,
    {
      model: model.name,
      input: [{ type: "audio", data: audio.toString("base64"), mime_type: "audio/mp3" }],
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

const countCharacters = (units: SpeechUnit[]) => units.reduce((total, { text }) => total + text.length, 0);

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
 * Transcribes one part. Every retry moves on to another key, and both the number of
 * failures and the time spent waiting for rate limits are capped.
 */
async function transcribePart(
  source: SpeechSource,
  part: SpeechPart,
  label: string,
  signal: AbortSignal,
  meetingId: string
): Promise<SpeechUnit[]> {
  let failures = 0;
  let waitedMs = 0;
  let secondLooks = 0;
  let fullest: SpeechUnit[] | null = null;

  const pickKey = async (): Promise<{ key: ApiKey; model: string }> => {
    const preferred = source.models[(failures + (source.isAnyModelFine ? secondLooks : 0)) % source.models.length];
    const models = source.isAnyModelFine ? [preferred, ...source.models.filter((model) => model !== preferred)] : [preferred];
    for (;;) {
      signal.throwIfAborted();
      for (const model of models) {
        const key = takeKey([], model);
        if (key) return { key, model };
      }
      if (waitedMs >= MAX_KEY_WAIT_MS) {
        throw new Error("Google Gemini is too busy right now. Please try again in a few minutes.");
      }
      if (waitedMs === 0) {
        addMeetingLog(meetingId, "info", "GEMINI", `${label} -> Google Gemini is busy. Waiting...`);
      }
      await sleep(5_000, signal);
      waitedMs += 5_000;
    }
  };

  for (;;) {
    const { key, model } = await pickKey();

    try {
      const units = await source.transcribe(part, model, key.value, signal);

      if (!fullest || countCharacters(units) > countCharacters(fullest)) fullest = units;
      if (!source.isIncomplete(units, part) || secondLooks === source.maxSecondLooks) return fullest;
      secondLooks++;
      addMeetingLog(meetingId, "info", "GEMINI", `${label} -> Something seems to be missing. Checking once more...`);
    } catch (error: any) {
      signal.throwIfAborted();
      if (error instanceof PermanentError) throw error;
      const status = error instanceof GeminiRequestError ? error.status : 0;

      if (status === 429) {
        restKey(key, parseGoogleRetryDelay(error.message), model);
        addMeetingLog(meetingId, "warning", "GEMINI", `${label} -> A Gemini key has reached its limit. Trying the next one...`);
        continue;
      }
      if (isKeyProblem(status, error.message)) {
        rejectKey(key, error.message);
        addMeetingLog(meetingId, "warning", "GEMINI", `${label} -> A Gemini key does not work. Trying the next one...`);
        continue;
      }

      failures++;
      console.warn(`[GEMINI TRANSCRIBE] ${label} failed on ${model} (${failures}/${MAX_ATTEMPTS}): ${error.message}`);
      if (failures >= MAX_ATTEMPTS) {
        if (fullest) return fullest;
        throw new Error(`${label} could not be transcribed: ${error.message}`);
      }
      addMeetingLog(meetingId, "warning", "GEMINI", `${label} -> ${model} is unavailable. Retrying...`);
      // Growing, randomized pauses keep parallel parts from retrying at the same moment.
      await sleep(Math.min(8_000, 500 * 2 ** failures) * (0.5 + Math.random() / 2), signal);
    }
  }
}

/** Adds to the results what a second look finds. Stops when the time is up or the limits are reached. */
async function findMissedWords(
  { parts, listenAgain }: SpeechSource,
  results: SpeechUnit[][],
  { until, concurrency, signal, meetingId }: { until: number; concurrency: number; signal: AbortSignal; meetingId: string }
): Promise<void> {
  const waiting = [...parts];
  const timeUp = AbortSignal.any([signal, AbortSignal.timeout(Math.max(0, until - Date.now()))]);
  setMaxListeners(MAX_PARALLEL_CHUNKS * 2, timeUp);
  let found = 0;

  const runWorker = async () => {
    for (let part = waiting.shift(); part && !timeUp.aborted; part = waiting.shift()) {
      const key = takeKey([], SPEECH_MODEL.name);
      if (!key) return;
      try {
        const units = addMissingWords(results[part.index], await listenAgain!(part, key.value, timeUp));
        found += units.length - results[part.index].length;
        results[part.index] = units;
      } catch (error) {
        if (timeUp.aborted) return;
        // Nothing is lost without it, so it is not tried again
        if (error instanceof GeminiRequestError && error.status === 429) restKey(key, parseGoogleRetryDelay(error.message), SPEECH_MODEL.name);
        console.warn(`[GEMINI TRANSCRIBE] No second look at part ${part.index + 1}: ${error instanceof Error ? error.message.slice(0, 200) : error}`);
      }
    }
  };
  addMeetingLog(meetingId, "info", "GEMINI", "Listening again for missed words...");
  await Promise.all(Array.from({ length: concurrency }, runWorker));
  addMeetingLog(meetingId, "success", "GEMINI", `The second look added ${found} word(s).`);
}

/**
 * Transcribes a recording with Gemini. It is split into overlapping parts, which are
 * transcribed in parallel, and the overlaps line up speakers between them.
 * The dictionary has names and special words whose spelling the AI should prefer.
 * Returns null when the user cancelled, and no entries when nobody speaks.
 */
export async function transcribeMeetingWithGemini(
  meetingId: string,
  audioUrl: string,
  { numSpeakers, dictionary }: { numSpeakers?: number; dictionary: string[] }
): Promise<{ entries: TranscriptEntry[]; knowsSpeakers: boolean } | null> {
  const controller = registerMeetingAbortController(meetingId);
  const { signal } = controller;
  setMaxListeners(MAX_PARALLEL_CHUNKS * 2, signal); // Every parallel request listens for cancellation
  const startedAt = Date.now();
  const elapsed = () => `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;

  const setProgress = (progressMessage: string) =>
    prisma.meeting.update({ where: { id: meetingId }, data: { progressMessage } }).catch(() => {});

  try {
    requireApiKeys("Google Gemini is not set up yet, so it cannot transcribe anything.");
    await setProgress("Preparing the recording...");
    const videoId = getYouTubeVideoId(audioUrl);
    const source = videoId
      ? await openYouTubeVideo(videoId, meetingId, dictionary)
      : await openRecording(audioUrl, meetingId, dictionary, signal);
    const { parts, totalSeconds } = source;
    const concurrency = Math.min(parts.length, MAX_PARALLEL_CHUNKS, Math.max(1, countReadyKeys()) * MAX_CHUNKS_PER_KEY);
    addMeetingLog(
      meetingId,
      "ai",
      "GEMINI",
      `Ready at ${elapsed()}: ${Math.round(totalSeconds / 60)} min in ${parts.length} part(s), ${concurrency} in parallel.`
    );
    if (dictionary.length > 0) {
      addMeetingLog(meetingId, "info", "GEMINI", `Using ${dictionary.length} word(s) from your dictionary.`);
    }
    await setProgress(`Transcribing audio (0/${parts.length} parts complete)...`);

    const results: SpeechUnit[][] = new Array(parts.length);
    let nextIndex = 0;
    let completed = 0;

    const runWorker = async () => {
      while (nextIndex < parts.length) {
        const part = parts[nextIndex++];
        const label = `Part ${part.index + 1}/${parts.length}`;
        results[part.index] = await transcribePart(source, part, label, signal, meetingId);
        completed++;
        addMeetingLog(meetingId, "success", "GEMINI", `${label} -> Transcribed at ${elapsed()} (${completed}/${parts.length}).`);
        await setProgress(`Transcribing audio (${completed}/${parts.length} parts complete)...`);
      }
    };
    await Promise.all(Array.from({ length: concurrency }, runWorker));
    signal.throwIfAborted();

    if (source.listenAgain) await findMissedWords(source, results, { until: startedAt + SECOND_LOOK_UNTIL_MS, concurrency, signal, meetingId });
    signal.throwIfAborted();

    const entries = source.assemble(results, numSpeakers);
    addMeetingLog(meetingId, "success", "STITCHER", `Transcript assembled at ${elapsed()} with ${entries.length} segments.`);
    return { entries, knowsSpeakers: source.knowsSpeakers ?? false };
  } catch (error) {
    if (signal.aborted) return null;
    // One lost part fails the job, so stop the others from using up more quota.
    controller.abort();
    throw error;
  } finally {
    unregisterMeetingAbortController(meetingId);
  }
}
