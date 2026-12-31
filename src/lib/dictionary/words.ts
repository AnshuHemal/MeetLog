/** A name or special word that the AI should write exactly like this. */
export interface Word {
  id: string;
  text: string;
  kind: WordKind;
}

export type WordKind = "NAME" | "BRAND" | "TECH" | "ACRONYM";

export const WORD_KINDS: Record<WordKind, string> = {
  NAME: "Person",
  BRAND: "Company or product",
  TECH: "Technical word",
  ACRONYM: "Abbreviation",
};

export const MAX_WORD_LENGTH = 80;
/** Gemini refuses a recording that comes with more. */
export const MAX_WORDS = 1000;
/** Google sees the best results up to here. */
export const RECOMMENDED_WORDS = 100;

export const isWordKind = (value: unknown): value is WordKind => typeof value === "string" && Object.hasOwn(WORD_KINDS, value);

/** Without extra spaces and line breaks. */
export const cleanWord = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
