import type { TranscriptLine } from "@/lib/chat/meetings";

type Line = Pick<TranscriptLine, "startTime" | "text">;

/** Shorter quotes, such as "yes" or "next week", could have been said anywhere. */
const MIN_WORDS = 3;
/** Share of the quoted words that have to be there when they do not match word for word. */
const MIN_OVERLAP = 0.7;

const toWords = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/**
 * Finds the line where the quoted words were said, or null. The AI copies words reliably but
 * misreads times in long transcripts, so its time only decides between several matches.
 */
export function findQuote(lines: Line[], quote: string, expectedSeconds: number | null): number | null {
  const quoted = toWords(quote);
  if (quoted.length < MIN_WORDS) return null;

  const words: string[] = [];
  const lineOfWord: number[] = [];
  lines.forEach(({ text }, line) => {
    for (const word of toWords(text)) {
      words.push(word);
      lineOfWord.push(line);
    }
  });

  const exact: number[] = [];
  for (let start = 0; start + quoted.length <= words.length; start++) {
    if (quoted.every((word, offset) => words[start + offset] === word)) exact.push(lineOfWord[start]);
  }
  return pickNearest(lines, exact.length > 0 ? exact : findSimilar(lines, quoted), expectedSeconds);
}

/** Lines that contain most of the words. A sentence can continue on the next line. */
function findSimilar(lines: Line[], quoted: string[]): number[] {
  const unique = [...new Set(quoted)];
  const wordsOfLines = lines.map(({ text }) => new Set(toWords(text)));
  const share = (sets: (Set<string> | undefined)[]) =>
    unique.filter((word) => sets.some((set) => set?.has(word))).length / unique.length;

  let best = MIN_OVERLAP;
  let found: number[] = [];
  wordsOfLines.forEach((words, index) => {
    if (!unique.some((word) => words.has(word))) return;
    const alone = share([words]);
    const overlap = Math.max(alone, share([words, wordsOfLines[index + 1]]) - 0.01); // Prefer a line that has them all
    if (overlap < best) return;
    if (overlap > best) found = [];
    best = overlap;
    found.push(index);
  });
  return found;
}

function pickNearest(lines: Line[], indexes: number[], expectedSeconds: number | null): number | null {
  if (indexes.length === 0) return null;
  if (expectedSeconds === null) return indexes[0];
  const distance = (index: number) => Math.abs(lines[index].startTime - expectedSeconds);
  return indexes.reduce((nearest, index) => (distance(index) < distance(nearest) ? index : nearest));
}
