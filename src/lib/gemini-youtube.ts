import axios from "axios";
import { isKeyProblem, parseGoogleRetryDelay, rejectKey, requireApiKeys, restKey, takeKey, type ApiKey } from "@/lib/api-keys";
import type { SpeechUnit } from "@/lib/transcript-stitcher";
import { GeminiRequestError, PermanentError } from "@/lib/transcription-errors";
import { toYouTubeUrl } from "@/lib/youtube";

/**
 * Gemini opens public YouTube videos by their link, so nothing has to be downloaded. The models
 * made for speech cannot do that. These two can, and the free plan allows many requests to them.
 */
export const YOUTUBE_MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];

const MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const SECTION_TIMEOUT_MS = 120_000;
const CHECK_TIMEOUT_MS = 20_000;
const SPEAKERS_TIMEOUT_MS = 45_000;
const MAX_CHECK_FAILURES = 4;
/** Longer ones cannot be finished before the hosting service stops the request, at the speed of a free key. */
const MAX_VIDEO_SECONDS = 3 * 60 * 60;

/** Gemini counts sound with this many tokens, which tells the exact length of a video. */
const SOUND_TOKENS_PER_SECOND = 32;
/** A longer silence than this is worth a second look. */
const SUSPICIOUS_GAP_SECONDS = 60;
/** A time this far outside its section is a mistake. */
const TIME_TOLERANCE_SECONDS = 5;
const CHARACTERS_PER_SECOND = 12;

/** Enough to see who speaks. The default of one would double what counts towards the limits. */
const PICTURES_PER_SECOND = 0.2;

/** Who speaks is looked up in this much of the video, with a picture every ten seconds. More would use up the limit of a free key. */
const SPEAKERS_LOOKUP_SECONDS = 60 * 60;
const SPEAKERS_PICTURES_PER_SECOND = 0.1;

const USE_A_FILE = "If it is yours, you can download it in YouTube Studio and upload the file.";
const NOT_PUBLIC = `Google Gemini cannot open this video. It can only read public ones, not private or unlisted ones. ${USE_A_FILE}`;
const NOT_PLAYABLE = `This YouTube video cannot be opened. It has to be public, and other websites have to be allowed to show it. ${USE_A_FILE}`;

interface Section {
  startSeconds: number;
  durationSeconds: number;
}

/** Somebody who speaks in the video. */
interface Participant {
  name: string;
  description: string;
}

interface SpokenSentence {
  time: string;
  speaker: string;
  text: string;
}

const getVideoPart = (videoId: string, section?: Section, picturesPerSecond?: number) => ({
  fileData: { fileUri: toYouTubeUrl(videoId) },
  ...(section && {
    videoMetadata: { startOffset: `${section.startSeconds.toFixed(3)}s`, endOffset: `${(section.startSeconds + section.durationSeconds).toFixed(3)}s`, ...(picturesPerSecond && { fps: picturesPerSecond }) },
  }),
});

async function post(path: string, body: object, apiKey: string, timeout: number, signal?: AbortSignal) {
  const { status, data } = await axios.post(`${MODELS_URL}/${path}`, body, {
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    timeout,
    validateStatus: () => true,
    signal,
  });
  if (status === 200) return data;

  const answer = JSON.stringify(data?.error ?? data ?? "").slice(0, 600);
  // The same status as for a blocked key, but the key is fine
  if (status === 403 && /caller does not have permission/i.test(answer)) throw new PermanentError(NOT_PUBLIC);
  throw new GeminiRequestError(`Gemini returned HTTP ${status}: ${answer}`, status);
}

/** For short questions about a video. Moves on to the next key, and then to the next model, when one cannot be used. */
async function askAboutVideo(method: "countTokens" | "generateContent", body: object, timeoutMs = CHECK_TIMEOUT_MS) {
  requireApiKeys("Google Gemini is not set up yet, so it cannot read videos.");

  for (const model of YOUTUBE_MODELS) {
    const triedKeys: ApiKey[] = [];
    let failures = 0;
    for (let key = takeKey([], model); key && failures < MAX_CHECK_FAILURES; key = takeKey(triedKeys, model)) {
      triedKeys.push(key);
      try {
        return await post(`${model}:${method}`, body, key.value, timeoutMs);
      } catch (error) {
        if (error instanceof PermanentError) throw error;
        const { message, status } = error instanceof GeminiRequestError ? error : { message: String(error), status: 0 };
        if (status === 429) restKey(key, parseGoogleRetryDelay(message), model);
        else if (isKeyProblem(status, message)) rejectKey(key, message);
        else if (status === 400) throw new PermanentError(NOT_PUBLIC);
        else failures++;
      }
    }
  }
  throw new Error("Google Gemini is too busy right now. Please try again in a few minutes.");
}

export async function getYouTubeVideoSeconds(videoId: string): Promise<number> {
  const data = await askAboutVideo("countTokens", { contents: [{ parts: [getVideoPart(videoId)] }] });
  const sound = data?.promptTokensDetails?.find(({ modality }: { modality: string }) => modality === "AUDIO")?.tokenCount ?? 0;
  const seconds = sound / SOUND_TOKENS_PER_SECOND;
  if (seconds === 0) throw new PermanentError("This YouTube video has no sound, so there is nothing to write down.");
  if (seconds > MAX_VIDEO_SECONDS) throw new PermanentError(`This YouTube video is longer than ${MAX_VIDEO_SECONDS / 3600} hours.`);
  return seconds;
}

/** The title of a video. Also tells whether the meeting page may play it. */
async function loadTitle(videoId: string): Promise<string | null> {
  const response = await axios
    .get("https://www.youtube.com/oembed", { params: { url: toYouTubeUrl(videoId), format: "json" }, timeout: CHECK_TIMEOUT_MS, validateStatus: () => true })
    .catch(() => null); // The title is not worth failing for
  if (response && [400, 401, 403, 404].includes(response.status)) throw new PermanentError(NOT_PLAYABLE);
  return response?.status === 200 && response.data?.title ? String(response.data.title) : null;
}

/** Checks a video before a meeting is made from it, so that problems show up in the form and not minutes later. */
export async function inspectYouTubeVideo(videoId: string): Promise<{ title: string | null; durationSeconds: number }> {
  const title = await loadTitle(videoId);
  const [seconds] = await Promise.all([
    getYouTubeVideoSeconds(videoId),
    // Only reading it shows whether it is public. When Gemini is busy, the transcription finds out.
    askAboutVideo("generateContent", {
      contents: [{ parts: [getVideoPart(videoId, { startSeconds: 0, durationSeconds: 1 }), { text: "Answer with OK." }] }],
      generationConfig: { maxOutputTokens: 5, mediaResolution: "MEDIA_RESOLUTION_LOW" },
    }).catch((error) => {
      if (error instanceof PermanentError) throw error;
    }),
  ]);
  return { title, durationSeconds: Math.round(seconds) };
}

const PARTICIPANTS_SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      name: { type: "STRING", description: "The name as shown or said. Empty if it is never shown or said." },
      description: { type: "STRING", description: "How to recognize this person: role, voice and looks, in at most 12 words" },
    },
    required: ["name", "description"],
  },
};

const readAnswer = (data: any) => JSON.parse((data?.candidates?.[0]?.content?.parts ?? []).map(({ text }: { text?: string }) => text ?? "").join(""));

/**
 * Finds out who speaks, so that all sections call the same person by the same name. Without it,
 * everybody is numbered anew in each section. The transcription also works when this fails.
 */
export async function findParticipants(videoId: string, totalSeconds: number): Promise<Participant[]> {
  const section = { startSeconds: 0, durationSeconds: Math.min(totalSeconds, SPEAKERS_LOOKUP_SECONDS) };
  const question =
    "List every person who speaks in this video, in the order of how much they speak. List each person once, and nobody who is only mentioned or only seen.";
  try {
    const data = await askAboutVideo(
      "generateContent",
      {
        contents: [{ parts: [getVideoPart(videoId, section, SPEAKERS_PICTURES_PER_SECOND), { text: question }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: PARTICIPANTS_SCHEMA,
          mediaResolution: "MEDIA_RESOLUTION_LOW",
          thinkingConfig: { thinkingLevel: "minimal" },
        },
      },
      SPEAKERS_TIMEOUT_MS,
    );
    const people: Participant[] = readAnswer(data);
    return people.map(({ name, description }, index) => ({ name: name?.trim() || `Person ${index + 1}`, description: description?.trim() ?? "" }));
  } catch (error) {
    if (error instanceof PermanentError) throw error;
    console.warn(`[YOUTUBE] The participants are not known: ${error instanceof Error ? error.message : error}`);
    return [];
  }
}

/** What helps the model to write names correctly. */
export interface TranscriptionHints {
  /** Names and special words of the workspace. */
  dictionary: string[];
  participants: Participant[];
}

const getInstructions = ({ dictionary, participants }: TranscriptionHints) =>
  [
    "Write down everything that is said in this part of the video, word for word, in the language that is spoken, from its first to its last second.",
    "Make one entry for each sentence. Recognize the speakers by their voice and by the picture.",
    "Leave nothing out, do not summarize or translate, and do not describe sounds or pictures. If nobody speaks, return an empty list.",
    ...(participants.length > 0
      ? [
          "These people speak in the video, but not all of them in this part. Label them exactly with these names, and only somebody else as Speaker 1, Speaker 2 and so on:",
          ...participants.map(({ name, description }) => `- ${name}${description && `: ${description}`}`),
        ]
      : []),
    ...(dictionary.length > 0 ? [`Spell these names and words exactly like this when they are said: ${dictionary.join(", ")}.`] : []),
  ].join("\n");

const SENTENCES_SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      time: { type: "STRING", description: "When the sentence begins, as MM:SS or H:MM:SS" },
      speaker: {
        type: "STRING",
        description:
          "The name of the person, if it is shown in the picture or said. Otherwise Speaker 1, Speaker 2 and so on. The same person always has the same label.",
      },
      text: { type: "STRING" },
    },
    required: ["time", "speaker", "text"],
  },
};

/** Reads "1:02:03" and "02:03.5". */
function parseTime(time: string): number | null {
  const parts = String(time).trim().split(":").map(Number);
  return parts.length <= 3 && parts.every((part) => part >= 0) ? parts.reduce((total, part) => total * 60 + part, 0) : null;
}

/** Turns the answer of a model into timed sentences. Their times count from the start of the section. */
export function toSpeechUnits(sentences: SpokenSentence[], { startSeconds, durationSeconds }: Section): SpeechUnit[] {
  const timed = sentences
    .map(({ time, speaker, text }) => ({ seconds: parseTime(time), speaker: String(speaker ?? "").trim() || "Speaker 1", text: String(text ?? "").trim() }))
    .filter((sentence): sentence is typeof sentence & { seconds: number } => sentence.text !== "" && sentence.seconds !== null);

  // The models count from the start of the video, but now and then from the start of the section
  const isInside = (seconds: number) => seconds >= -TIME_TOLERANCE_SECONDS && seconds <= durationSeconds + TIME_TOLERANCE_SECONDS;
  const countInside = (offset: number) => timed.filter(({ seconds }) => isInside(seconds - offset)).length;
  const offset = countInside(startSeconds) >= countInside(0) ? startSeconds : 0;

  let previousStart = 0;
  const units = timed
    .filter(({ seconds }) => isInside(seconds - offset))
    .map(({ seconds, speaker, text }) => {
      const start = Math.min(durationSeconds, Math.max(previousStart, seconds - offset));
      previousStart = start;
      const isNumbered = /^(unknown|speaker)?[\s_-]*\d*$/i.test(speaker);
      return { text: `${text} `, speaker, ...(!isNumbered && { speakerName: speaker }), start, end: start };
    });

  // Only the beginnings are known. A sentence ends with the next one, or earlier when it is short.
  return units.map((unit, index) => {
    const spokenUntil = unit.start + 1 + unit.text.length / CHARACTERS_PER_SECOND;
    return { ...unit, end: Math.max(unit.start, Math.min(spokenUntil, units[index + 1]?.start ?? durationSeconds)) };
  });
}

/** The models sometimes leave out some minutes. That shows as a long time without a new sentence, also before the first and after the last one. */
export function hasGap(units: SpeechUnit[], durationSeconds: number): boolean {
  const starts = [0, ...units.map(({ start }) => start), durationSeconds];
  return starts.slice(1).some((start, index) => start - starts[index] > SUSPICIOUS_GAP_SECONDS);
}

export async function transcribeYouTubeSection(
  videoId: string,
  section: Section,
  model: string,
  hints: TranscriptionHints,
  apiKey: string,
  signal: AbortSignal
): Promise<SpeechUnit[]> {
  const data = await post(
    `${model}:generateContent`,
    {
      contents: [{ parts: [getVideoPart(videoId, section, PICTURES_PER_SECOND), { text: getInstructions(hints) }] }],
      generationConfig: {
        // A low temperature makes Gemini refuse talks that are published elsewhere
        responseMimeType: "application/json",
        responseSchema: SENTENCES_SCHEMA,
        mediaResolution: "MEDIA_RESOLUTION_LOW",
        thinkingConfig: { thinkingLevel: "minimal" },
      },
    },
    apiKey,
    SECTION_TIMEOUT_MS,
    signal,
  );
  const candidate = data?.candidates?.[0];
  if (candidate?.finishReason === "RECITATION") throw new GeminiRequestError("Gemini does not write down this part, because its text is published elsewhere.", 0);
  if (candidate?.finishReason !== "STOP") throw new GeminiRequestError(`Gemini stopped early (${candidate?.finishReason ?? data?.promptFeedback?.blockReason ?? "no answer"}).`, 0);

  return toSpeechUnits(readAnswer(data), section);
}
