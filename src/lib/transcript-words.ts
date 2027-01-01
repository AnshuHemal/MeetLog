import type { SpeechUnit } from "./transcript-stitcher";

/** Compares what was heard in the same seconds by two requests, word by word. Pure, like the stitcher. */

/** The same word can get slightly different times. */
const SAME_WORD_SECONDS = 1.5;
/** A word of one list that overlaps with another word of the other list was only heard differently. */
const TOUCHING_SECONDS = 0.15;
/** Words that follow each other this closely belong together. */
const GROUP_PAUSE_SECONDS = 0.8;
/** From this many words on, it is clear in which scripts people are written down. */
const ENOUGH_WORDS = 20;

const toKey = ({ text }: SpeechUnit) => text.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** Pairs of positions that hold the same word at about the same time, in order. As many as possible. */
export function matchWords(a: SpeechUnit[], b: SpeechUnit[]): [number, number][] {
  const keysA = a.map(toKey);
  const keysB = b.map(toKey);
  const isSame = (i: number, j: number) => keysA[i] !== "" && keysA[i] === keysB[j] && Math.abs(a[i].start - b[j].start) < SAME_WORD_SECONDS;

  const lengths = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i][j] = isSame(i, j) ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }

  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (isSame(i, j)) pairs.push([i++, j++]);
    else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

const SCRIPTS = ["Latin", "Devanagari", "Gujarati", "Arabic", "Bengali", "Gurmukhi", "Tamil", "Telugu", "Kannada", "Malayalam", "Oriya", "Cyrillic", "Greek", "Hebrew", "Thai", "Hangul", "Hiragana", "Katakana", "Han"].map(
  (name) => new RegExp(`\\p{Script=${name}}`, "u"),
);
const findScript = ({ text }: SpeechUnit) => SCRIPTS.findIndex((script) => script.test(text));

/**
 * Adds the words that only a second request heard. What both heard, or heard differently, stays as it
 * is. A word on its own is only added in a pause, because it could also be a noise, and so is
 * nothing in a script that nobody uses here.
 */
export function addMissingWords(units: SpeechUnit[], secondLook: SpeechUnit[]): SpeechUnit[] {
  const pairs = matchWords(units, secondLook);
  const matched = new Set(pairs.map(([i]) => i));
  const alsoHeard = new Set(pairs.map(([, j]) => j));
  const unmatched = units.filter((_, index) => !matched.has(index));
  const touches = (word: SpeechUnit, others: SpeechUnit[]) => others.some(({ start, end }) => end > word.start - TOUCHING_SECONDS && start < word.end + TOUCHING_SECONDS);

  const scripts = new Set(units.map(findScript));
  const isKnownScript = (word: SpeechUnit) => units.length < ENOUGH_WORDS || scripts.has(findScript(word));
  const isRepeated = (word: SpeechUnit) => units.some((unit) => toKey(unit) === toKey(word) && Math.abs(unit.start - word.start) < SAME_WORD_SECONDS);

  const groups: SpeechUnit[][] = [];
  secondLook.forEach((word, index) => {
    if (alsoHeard.has(index) || toKey(word) === "" || !isKnownScript(word) || touches(word, unmatched) || isRepeated(word)) return;
    const last = groups.at(-1);
    if (last && word.start - last[last.length - 1].end < GROUP_PAUSE_SECONDS) last.push(word);
    else groups.push([word]);
  });
  const missing = groups.filter((group) => group.length > 1 || !touches(group[0], units)).flat();
  if (missing.length === 0) return units;

  const nameSpeaker = translateSpeakers(units, secondLook, pairs);
  return [...units, ...missing.map((word) => ({ ...word, ...nameSpeaker(word) }))].sort((a, b) => a.start - b.start);
}

/** Labels are made anew in every request. Whoever says the same words is the same person. */
function translateSpeakers(units: SpeechUnit[], secondLook: SpeechUnit[], pairs: [number, number][]) {
  const votes = new Map<string, Map<string, number>>();
  for (const [i, j] of pairs) {
    const row = votes.get(secondLook[j].speaker) ?? new Map<string, number>();
    votes.set(secondLook[j].speaker, row.set(units[i].speaker, (row.get(units[i].speaker) ?? 0) + 1));
  }
  const winners = new Map([...votes].map(([label, row]) => [label, [...row].reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0]]));

  return (word: SpeechUnit): Pick<SpeechUnit, "speaker"> => {
    const nearest = units.reduce((best, unit) => (Math.abs(unit.start - word.start) < Math.abs(best.start - word.start) ? unit : best));
    return { speaker: winners.get(word.speaker) ?? nearest.speaker };
  };
}

/** How loud a track is at a moment, compared with its own loud speech. In decibels, so usually below zero. */
export type LoudnessAt = (start: number, end: number) => number;

/** A word on its own can really be said by two people at once. */
const CLEARLY_QUIETER_DB = 12;

/**
 * A microphone also hears the loudspeaker, so the other side can be on both tracks. Keeps those
 * words only on the track where they are louder.
 */
export function removeEcho(tracks: [SpeechUnit[], SpeechUnit[]], loudness: [LoudnessAt, LoudnessAt]): [SpeechUnit[], SpeechUnit[]] {
  const pairs = matchWords(...tracks);
  const echoes: [Set<number>, Set<number>] = [new Set(), new Set()];

  pairs.forEach((pair, index) => {
    const difference = loudness[0](tracks[0][pair[0]].start, tracks[0][pair[0]].end) - loudness[1](tracks[1][pair[1]].start, tracks[1][pair[1]].end);
    const isNext = (other?: [number, number]) => other !== undefined && Math.abs(other[0] - pair[0]) === 1 && Math.abs(other[1] - pair[1]) === 1;
    const isInRow = isNext(pairs[index - 1]) || isNext(pairs[index + 1]);
    if (!isInRow && Math.abs(difference) < CLEARLY_QUIETER_DB) return;
    const quieter = difference < 0 ? 0 : 1;
    echoes[quieter].add(pair[quieter]);
  });
  return [tracks[0].filter((_, index) => !echoes[0].has(index)), tracks[1].filter((_, index) => !echoes[1].has(index))];
}
