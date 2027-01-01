/**
 * Turns raw speech-model output into one continuous, speaker-consistent transcript.
 * Everything here is pure: no network, database or file access.
 */

import { matchWords } from "./transcript-words";

/** A word, or a whole phrase when the model only gives phrase timings. */
export interface SpeechUnit {
  /** Includes any trailing space, so units can be joined directly. */
  text: string;
  speaker: string;
  /** Set when the model recognized the person. Somebody with the same name in another chunk is the same person. */
  speakerName?: string;
  start: number;
  end: number;
}

export interface TranscribedChunk {
  startSeconds: number;
  durationSeconds: number;
  /** Times are relative to the start of the chunk. */
  units: SpeechUnit[];
}

export interface TranscriptEntry {
  speaker_id: string;
  start_time_seconds: number;
  end_time_seconds: number;
  transcript: string;
}

const SENTENCE_END = /[.?!।॥。？！]["'”’)\]]*\s*$/;

/** Shared talk time needed in an overlap before two labels count as the same person. */
const MIN_SPEAKER_MATCH_SECONDS = 0.5;
/** Long turns are split at the next sentence end after this, to keep segments readable. */
const SEGMENT_SOFT_LIMIT_SECONDS = 15;
const SEGMENT_HARD_LIMIT_SECONDS = 40;
/** As short as a "yes" in the pause of somebody else. */
const SHORTEST_ANSWER_SECONDS = 0.25;

/** Offsets arrive as strings such as "12.340s". */
function parseOffset(value: unknown): number | null {
  const seconds = parseFloat(String(value ?? ""));
  return Number.isFinite(seconds) ? seconds : null;
}

/**
 * Reads the word_info annotations of a Gemini Interactions API transcription.
 * Returns an empty list when the audio contains no speech.
 */
export function parseTranscriptionResponse(data: any): SpeechUnit[] {
  if (data?.status !== "completed") {
    throw new Error(`Transcription ended with status "${data?.status ?? "unknown"}".`);
  }

  const units: SpeechUnit[] = [];
  const contents = (data.steps ?? []).flatMap((step: any) => step?.content ?? []);

  for (const content of contents) {
    const text = String(content?.text ?? "");
    const words = (content?.annotations ?? []).filter((a: any) => a?.type === "word_info");
    if (text.trim() && words.length === 0) {
      throw new Error("Transcription returned text without word timings.");
    }

    // Indexes are UTF-8 byte offsets, so the text has to be cut as bytes, not characters.
    const bytes = Buffer.from(text, "utf8");
    words.forEach((word: any, i: number) => {
      const from = i === 0 && Number.isInteger(word.start_index) ? 0 : word.start_index; // Nothing before the first word gets lost
      const to = words[i + 1]?.start_index ?? bytes.length;
      const start = parseOffset(word.start_offset) ?? units[units.length - 1]?.end ?? 0;
      const isLast = i === words.length - 1;
      const hasIndexes = Number.isInteger(from) && to > from;
      units.push({
        text: hasIndexes ? bytes.toString("utf8", from, to) + (isLast ? " " : "") : `${word.text} `,
        speaker: String(word.speaker ?? "spk:0"),
        start,
        end: Math.max(start, parseOffset(word.end_offset) ?? start),
      });
    });
  }

  return units;
}

function midpoint(unit: SpeechUnit): number {
  return (unit.start + unit.end) / 2;
}

function sharedSeconds(a: SpeechUnit, b: SpeechUnit): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

/**
 * Pairs speakers so that the total shared talk time is as high as possible. Taking the
 * strongest pair first is not enough: one mislabelled sentence could then swap two people.
 * A chunk has at most 8 speakers, so checking every combination is cheap.
 */
function pairSpeakers(shared: Map<string, Map<string, number>>): Map<string, string> {
  const knownSpeakers = [...new Set([...shared.values()].flatMap((row) => [...row.keys()]))];
  // Best result so far for each set of already used known speakers, stored as bits.
  let best = new Map<number, { score: number; pairs: Array<[string, string]> }>([
    [0, { score: 0, pairs: [] }],
  ]);

  for (const [local, row] of shared) {
    const next = new Map(best);
    for (const [used, { score, pairs }] of best) {
      knownSpeakers.forEach((known, bit) => {
        const seconds = row.get(known) ?? 0;
        if (seconds < MIN_SPEAKER_MATCH_SECONDS || used & (1 << bit)) return;
        const key = used | (1 << bit);
        if (score + seconds > (next.get(key)?.score ?? -1)) {
          next.set(key, { score: score + seconds, pairs: [...pairs, [local, known]] });
        }
      });
    }
    best = next;
  }

  return new Map([...best.values()].reduce((a, b) => (b.score > a.score ? b : a)).pairs);
}

/** Finds a person by name. "Asha" and "Asha Rao" are the same, unless there is another Asha. */
function findByName(name: string, speakersByName: Map<string, string>): string | undefined {
  const getWords = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const words = getWords(name);
  if (words.length === 0) return undefined;

  const exact = [...speakersByName].filter(([known]) => getWords(known).join(" ") === words.join(" "));
  const similar = [...speakersByName].filter(([known]) => {
    const knownWords = getWords(known);
    return words.every((word) => knownWords.includes(word)) || knownWords.every((word) => words.includes(word));
  });
  const speakers = new Set((exact.length > 0 ? exact : similar).map(([, speaker]) => speaker));
  return speakers.size === 1 ? [...speakers][0] : undefined;
}

/**
 * Speaker labels restart in every chunk. Both chunks heard the same overlap, so whoever
 * talks at the same moment in both is the same person. Where the model knows names, they decide.
 */
function matchSpeakers(
  previous: SpeechUnit[],
  next: SpeechUnit[],
  overlapStart: number,
  overlapEnd: number,
  createSpeaker: () => string,
  speakersByName: Map<string, string>,
  expectedSpeakers?: number
): Map<string, string> {
  const names = new Map(next.flatMap((u) => (u.speakerName ? [[u.speaker, u.speakerName] as const] : [])));
  const mapping = new Map<string, string>();
  for (const [local, name] of names) {
    const known = findByName(name, speakersByName);
    if (known) mapping.set(local, known);
  }
  const foundByName = new Set(mapping.values());
  const namedSpeakers = new Set(speakersByName.values());

  const inOverlap = (u: SpeechUnit) => u.end > overlapStart && u.start < overlapEnd;
  const before = previous.filter(inOverlap);
  const after = next.filter(inOverlap);

  const shared = new Map<string, Map<string, number>>();
  for (const b of after) {
    if (mapping.has(b.speaker)) continue;
    const row = shared.get(b.speaker) ?? new Map<string, number>();
    shared.set(b.speaker, row);
    for (const a of before) {
      // Already somebody else here, or somebody with another name
      if (foundByName.has(a.speaker) || (names.has(b.speaker) && namedSpeakers.has(a.speaker))) continue;
      row.set(a.speaker, (row.get(a.speaker) ?? 0) + sharedSeconds(a, b));
    }
  }
  for (const [local, known] of pairSpeakers(shared)) mapping.set(local, known);
  const taken = new Set(mapping.values());

  // Speakers who were silent during the overlap cannot be matched by voice timing.
  const knownSpeakers = [...new Set(previous.map((u) => u.speaker))];
  const unmatched = [...new Set(next.map((u) => u.speaker))].filter((s) => !mapping.has(s));
  for (const local of unmatched) {
    const free = knownSpeakers.filter((s) => !taken.has(s) && !(names.has(local) && namedSpeakers.has(s)));
    const isOnlyOption = unmatched.length === 1 && free.length === 1;
    const isFull = expectedSpeakers !== undefined && knownSpeakers.length >= expectedSpeakers;
    // A separate label is easy to merge by renaming; two people merged by mistake is not.
    const speaker = free.length > 0 && (isOnlyOption || isFull) ? free[0] : createSpeaker();
    mapping.set(local, speaker);
    taken.add(speaker);
  }
  for (const [local, name] of names) speakersByName.set(name, mapping.get(local)!);
  return mapping;
}

/** Prefers to switch chunks at a sentence end near the middle of the overlap. */
function chooseCut(previous: SpeechUnit[], overlapStart: number, overlapEnd: number): number {
  const middle = (overlapStart + overlapEnd) / 2;
  const sentenceEnds = previous
    .filter((u) => u.end > overlapStart && u.end < overlapEnd && SENTENCE_END.test(u.text))
    .map((u) => u.end);
  return sentenceEnds.reduce(
    (best, end) => (Math.abs(end - middle) < Math.abs(best - middle) ? end : best),
    sentenceEnds[0] ?? middle
  );
}

/**
 * Joins two parts at a word that both have heard, near the middle of the overlap and if possible at
 * the end of a sentence. Cutting both at the same second instead loses a word whenever they give
 * it different times. Null when they have no word in common there.
 */
function joinAtSharedWord(previous: SpeechUnit[], next: SpeechUnit[], overlapStart: number, overlapEnd: number): SpeechUnit[] | null {
  const from = previous.findIndex((u) => u.end > overlapStart);
  const afterOverlap = next.findIndex((u) => u.start >= overlapEnd);
  if (from === -1) return null;
  const pairs = matchWords(previous.slice(from), next.slice(0, afterOverlap === -1 ? next.length : afterOverlap));
  if (pairs.length === 0) return null;

  const target = chooseCut(previous, overlapStart, overlapEnd);
  const distance = ([i]: [number, number]) => Math.abs(previous[from + i].end - target);
  const [i, j] = pairs.reduce((best, pair) => (distance(pair) < distance(best) ? pair : best));
  return [...previous.slice(0, from + i + 1), ...next.slice(j + 1)];
}

/**
 * Joins chunks on the global timeline, removes the repeated overlap and keeps speaker
 * labels consistent. Chunks must be in order.
 */
export function stitchChunks(chunks: TranscribedChunk[], expectedSpeakers?: number): SpeechUnit[] {
  let merged: SpeechUnit[] = [];
  let previousEnd = 0;
  let speakerCount = 0;
  const createSpeaker = () => `speaker-${++speakerCount}`;
  const speakersByName = new Map<string, string>();

  for (const chunk of chunks) {
    const units = chunk.units.map((u) => ({
      ...u,
      start: u.start + chunk.startSeconds,
      end: u.end + chunk.startSeconds,
    }));
    const mapping = matchSpeakers(
      merged,
      units,
      chunk.startSeconds,
      previousEnd,
      createSpeaker,
      speakersByName,
      expectedSpeakers
    );
    const relabelled = units.map((u) => ({ ...u, speaker: mapping.get(u.speaker)! }));

    if (merged.length === 0) {
      merged = relabelled;
    } else {
      const cut = chooseCut(merged, chunk.startSeconds, previousEnd);
      merged = joinAtSharedWord(merged, relabelled, chunk.startSeconds, previousEnd) ?? [
        ...merged.filter((u) => midpoint(u) < cut),
        ...relabelled.filter((u) => midpoint(u) >= cut),
      ];
    }
    previousEnd = chunk.startSeconds + chunk.durationSeconds;
  }

  return merged;
}

const roundTime = (seconds: number) => Math.round(seconds * 100) / 100;

/**
 * For people on tracks of their own. Each track becomes readable segments by itself, so that nobody
 * is interrupted in the middle of a sentence when two talk at once. A segment ends where somebody
 * else has begun to talk, at the end of a sentence or in a pause.
 */
export function buildEntriesOfTracks(tracks: SpeechUnit[][]): TranscriptEntry[] {
  const numbers = new Map<string, number>();
  return tracks
    .flatMap((units, track) => buildTranscriptEntries(units, findAnswers(tracks.filter((_, other) => other !== track).flat())).map((entry) => ({ ...entry, speaker_id: `${track}:${entry.speaker_id}` })))
    .sort((a, b) => a.start_time_seconds - b.start_time_seconds)
    .map((entry) => {
      if (!numbers.has(entry.speaker_id)) numbers.set(entry.speaker_id, numbers.size + 1);
      return { ...entry, speaker_id: `Speaker ${numbers.get(entry.speaker_id)}` };
    });
}

/** Tells whether somebody else has begun to talk since the first word, and it is a good moment to let them. */
function findAnswers(others: SpeechUnit[]) {
  const starts = others.map(({ start }) => start).sort((a, b) => a - b);
  return (first: SpeechUnit, last: SpeechUnit, next: SpeechUnit) => {
    if (next.start - last.end < SHORTEST_ANSWER_SECONDS && !SENTENCE_END.test(last.text)) return false;
    let low = 0;
    for (let high = starts.length; low < high; ) {
      const middle = (low + high) >> 1;
      if (starts[middle] <= first.start) low = middle + 1;
      else high = middle;
    }
    return starts[low] < next.start;
  };
}

/** Groups units into readable segments and numbers speakers by who talks first. */
export function buildTranscriptEntries(units: SpeechUnit[], isAnswered: (first: SpeechUnit, last: SpeechUnit, next: SpeechUnit) => boolean = () => false): TranscriptEntry[] {
  const speakerNumbers = new Map<string, number>();
  const entries: TranscriptEntry[] = [];
  let group: SpeechUnit[] = [];

  const flush = () => {
    const transcript = group.map((u) => u.text).join("").replace(/\s+/g, " ").trim();
    if (transcript) {
      const { speaker, start } = group[0];
      if (!speakerNumbers.has(speaker)) speakerNumbers.set(speaker, speakerNumbers.size + 1);
      entries.push({
        speaker_id: `Speaker ${speakerNumbers.get(speaker)}`,
        start_time_seconds: roundTime(start),
        end_time_seconds: roundTime(Math.max(start + 0.1, group[group.length - 1].end)),
        transcript,
      });
    }
    group = [];
  };

  for (const unit of units) {
    if (group.length > 0) {
      const last = group[group.length - 1];
      const length = last.end - group[0].start;
      const isLongEnough = length >= SEGMENT_SOFT_LIMIT_SECONDS && SENTENCE_END.test(last.text);
      const isNewTurn = unit.speaker !== last.speaker || isAnswered(group[0], last, unit);
      if (isNewTurn || isLongEnough || length >= SEGMENT_HARD_LIMIT_SECONDS) {
        flush();
      }
    }
    group.push(unit);
  }
  flush();

  return entries;
}
