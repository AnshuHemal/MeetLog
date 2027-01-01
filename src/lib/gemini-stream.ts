import { TEXT_MODELS } from "@/lib/gemini";
import { countReadyKeys, isKeyProblem, isKeyReady, parseGoogleRetryDelay, rejectKey, restKey, waitForKey, type ApiKey } from "@/lib/api-keys";

/** Longest wait for the first words, whatever the model is allowed elsewhere. Someone is watching. */
const FIRST_WORDS_TIMEOUT_MS = 40_000;
const SILENCE_TIMEOUT_MS = 20_000;
const MAX_KEY_WAIT_MS = 30_000;
/** A key at its limit does not count while there are others to try. */
const MAX_ATTEMPTS = 4;
const OVERLOAD_PAUSE_MS = 1000;

const [FAST_MODEL, ...OTHER_MODELS] = TEXT_MODELS;
/** The fast model gets a second chance: it is often overloaded for a moment, and the others are much slower. */
const MODELS_TO_TRY = [FAST_MODEL, FAST_MODEL, ...OTHER_MODELS];

export interface GeminiTurn {
  role: "user" | "model";
  text: string;
}

interface StreamRequest {
  system: string;
  turns: GeminiTurn[];
  /** The form of the answer when it should be JSON. */
  schema?: object;
  /** Tells the reader why it takes longer. */
  onDelay: (reason: string) => void;
}

/** Every key and model was tried without a complete answer. */
export class AiUnavailableError extends Error {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class GeminiHttpError extends Error {
  constructor(readonly status: number, readonly body: string) {
    super(`Gemini answered ${status}`);
  }
}

/**
 * Streams an answer piece by piece. Switches to another key or model by itself. If that happens
 * after some text was already sent, it yields `restart` first, because the new answer differs.
 */
export async function* streamGeminiText(request: StreamRequest): AsyncGenerator<{ text: string } | { restart: true }> {
  const triedKeys: ApiKey[] = [];
  const onWait = (seconds: number) => request.onDelay(`The AI is busy. Trying again in ${seconds} seconds`);

  for (let attempts = 0; attempts < MAX_ATTEMPTS; ) {
    const key = await waitForKey(triedKeys, MAX_KEY_WAIT_MS, onWait, FAST_MODEL.name);
    if (!key) break;

    let isRejected = false;
    let isFull = false;
    for (const [index, model] of MODELS_TO_TRY.entries()) {
      if (!isKeyReady(key, model.name)) continue;
      let hasText = false;
      try {
        for await (const text of readAnswer(model, key.value, request)) {
          hasText = true;
          yield { text };
        }
        if (!hasText) throw new Error("Gemini sent an empty answer.");
        return;
      } catch (error) {
        console.warn(`[GEMINI] ${model.name} failed: ${error instanceof Error ? error.message : error}`);
        if (hasText) yield { restart: true };
        if (MODELS_TO_TRY[index + 1] !== model) request.onDelay("The AI is slow right now. Still working on it");
        if (!(error instanceof GeminiHttpError)) continue;
        if (error.status >= 500 && index === 0) await sleep(OVERLOAD_PAUSE_MS);

        if (isKeyProblem(error.status, error.body)) {
          isRejected = true;
          rejectKey(key, error.body);
          break;
        }
        if (error.status === 429) {
          isFull = true;
          restKey(key, parseGoogleRetryDelay(error.body), model.name);
          // Limits are per model: with no other key left, the next model may still have room.
          if (countReadyKeys([...triedKeys, key], FAST_MODEL.name) > 0) break;
        }
      }
    }

    triedKeys.push(key);
    if (!(isFull || isRejected) || countReadyKeys(triedKeys, FAST_MODEL.name) === 0) attempts++;
  }

  throw new AiUnavailableError();
}

/** The whole answer at once, as data in the form of the schema. */
export async function askGeminiForData(request: Omit<StreamRequest, "schema" | "onDelay"> & { schema: object }): Promise<unknown> {
  let json = "";
  for await (const piece of streamGeminiText({ ...request, onDelay: () => {} })) {
    json = "restart" in piece ? "" : json + piece.text;
  }
  return JSON.parse(json);
}

async function* readAnswer(
  model: (typeof TEXT_MODELS)[number],
  apiKey: string,
  { system, turns, schema }: StreamRequest,
): AsyncGenerator<string> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const allowSilenceFor = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error(`No answer within ${ms / 1000} seconds.`)), ms);
  };

  try {
    allowSilenceFor(Math.min(model.timeoutMs, FIRST_WORDS_TIMEOUT_MS));
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model.name}:streamGenerateContent?alt=sse`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: turns.map(({ role, text }) => ({ role, parts: [{ text }] })),
          generationConfig: {
            thinkingConfig: { thinkingLevel: model.thinkingLevel },
            ...(schema && { responseMimeType: "application/json", responseSchema: schema }),
          },
        }),
        cache: "no-store",
        signal: controller.signal,
      },
    );
    if (!response.ok || !response.body) throw new GeminiHttpError(response.status, await response.text());

    let isFinished = false;
    let unread = "";
    const decoder = new TextDecoder();
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      allowSilenceFor(SILENCE_TIMEOUT_MS);
      const lines = (unread + decoder.decode(chunk, { stream: true })).split(/\r?\n/);
      unread = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const candidate = JSON.parse(line.slice(5)).candidates?.[0];
        for (const part of candidate?.content?.parts ?? []) {
          if (part.text && !part.thought) yield part.text;
        }
        if (candidate?.finishReason) isFinished = true;
      }
    }
    if (!isFinished) throw new Error("The answer was cut off.");
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
