import { PermanentError } from "@/lib/transcription-errors";

export interface ApiKey {
  /** Where it is set, such as "GEMINI_API_KEY_3", or "GEMINI_API_KEY (2)" for the second one in a list. Safe to log. */
  name: string;
  value: string;
}

/** Where Google does not say how long a key has to rest. */
const DEFAULT_REST_SECONDS = 25;
const MIN_REST_SECONDS = 10;
const REJECTED_REST_SECONDS = 24 * 60 * 60;
/** Before the same key is asked again after a failure that was not its fault. */
const RETRY_PAUSE_MS = 2000;

/** Until when a key is left alone: by its value for everything, and by its value and a model for that model. */
const restsUntil = new Map<string, number>();
/** When a key was taken last, as a running number, by its value. */
const lastTurns = new Map<string, number>();
let turn = 0;

/**
 * The API keys of Google Gemini. They only come from the environment: the file .env on this computer,
 * and the environment variables of the hosting service online. Any of these works, also together:
 *
 *   GEMINI_API_KEY=key            one key, or several with commas between them
 *   GEMINI_API_KEYS=key,key,key   the same
 *   GEMINI_API_KEY_1=key          one variable for each key, with any number
 */
export function getApiKeys(): ApiKey[] {
  const names = Object.keys(process.env).filter((name) => /^GEMINI_API_KEYS?(_\d+)?$/.test(name));

  const keys = new Map<string, ApiKey>(); // By value, so that a key that is set twice counts once
  for (const name of names) {
    const values = (process.env[name] ?? "").split(/[\s,;"']+/).filter((value) => value && !/^your[-_]/i.test(value)); // Not the examples
    for (const [index, value] of values.entries()) {
      if (!keys.has(value)) keys.set(value, { name: values.length > 1 ? `${name} (${index + 1})` : name, value });
    }
  }
  return [...keys.values()];
}

/** Stops when nobody has set a key. The message is for the user; the log has the details. */
export function requireApiKeys(message: string) {
  if (getApiKeys().length > 0) return;
  console.error(`[API KEYS] GEMINI_API_KEY is not set in the environment.`);
  throw new PermanentError(message);
}

const getModelEntry = (value: string, model: string) => `${value} ${model}`;

/** Google counts the limits of each model on its own, so a key may be full for one and free for another. */
const getRestEnd = ({ value }: ApiKey, model?: string) =>
  Math.max(restsUntil.get(value) ?? 0, (model && restsUntil.get(getModelEntry(value, model))) || 0);

export const isKeyReady = (key: ApiKey, model: string) => getRestEnd(key, model) <= Date.now();

/** The keys that may be used right now, beginning with the one that was not used for the longest time. */
function getReadyKeys(triedKeys: ApiKey[], model?: string): ApiKey[] {
  const now = Date.now();
  return getApiKeys()
    .filter((key) => getRestEnd(key, model) <= now && !triedKeys.some((tried) => tried.value === key.value))
    .sort((a, b) => getLastTurn(a) - getLastTurn(b));
}

/** Unused keys come first, in random order: servers that start together should not all begin with the same key. */
function getLastTurn({ value }: ApiKey): number {
  if (!lastTurns.has(value)) lastTurns.set(value, -Math.random());
  return lastTurns.get(value)!;
}

export const countReadyKeys = (triedKeys: ApiKey[] = [], model?: string) => getReadyKeys(triedKeys, model).length;

/** The next key in turn. Null when all of them were tried or have to rest. */
export function takeKey(triedKeys: ApiKey[] = [], model?: string): ApiKey | null {
  const key = getReadyKeys(triedKeys, model)[0] ?? null;
  if (key) lastTurns.set(key.value, ++turn);
  return key;
}

/** Like takeKey, but if there is none it waits for the first key that can be used again. */
export async function waitForKey(
  triedKeys: ApiKey[],
  maxWaitMs: number,
  onWait: (seconds: number) => void,
  model?: string,
): Promise<ApiKey | null> {
  const readyKey = takeKey(triedKeys, model);
  if (readyKey) return readyKey;

  const now = Date.now();
  const [next] = getApiKeys()
    .map((key) => ({ key, waitMs: Math.max(getRestEnd(key, model) - now, RETRY_PAUSE_MS) }))
    .sort((a, b) => a.waitMs - b.waitMs);
  if (!next || next.waitMs > maxWaitMs) return null;

  onWait(Math.ceil(next.waitMs / 1000));
  await new Promise((resolve) => setTimeout(resolve, next.waitMs));
  return next.key;
}

/** For a key that has reached its limit for a model. */
export function restKey({ name, value }: ApiKey, seconds: number, model: string) {
  const restSeconds = Math.max(MIN_REST_SECONDS, seconds);
  restsUntil.set(getModelEntry(value, model), Date.now() + restSeconds * 1000);
  console.warn(`[API KEYS] ${name} has reached its limit for ${model} and rests for ${restSeconds} seconds.`);
}

/** For a key that is wrong, blocked or out of credits. It is left alone for a day, or until the next start. */
export function rejectKey({ name, value }: ApiKey, reason: string) {
  restsUntil.set(value, Date.now() + REJECTED_REST_SECONDS * 1000);
  // Google repeats the key in some of its answers
  console.error(`[API KEYS] ${name} was rejected: ${reason.replaceAll(value, "***").slice(0, 300)}`);
}

/** A wrong key gives 400 at Google, and a blocked one 403. */
export const isKeyProblem = (status: number, answer: string) =>
  status === 401 || status === 402 || status === 403 || (status === 400 && /api[ _]key/i.test(answer));

/** How long Google wants a key to rest, taken from its answer. */
export function parseGoogleRetryDelay(answer: string): number {
  const seconds = Number(answer.match(/retry in\s*([\d.]+)\s*s/i)?.[1] ?? answer.match(/retryDelay\\?"?:\s*\\?"(\d+)s/i)?.[1]);
  return seconds > 0 ? Math.ceil(seconds) + 1 : DEFAULT_REST_SECONDS;
}
