/** Two voices that belong to one person: everything `speakerId` said was said by `into`. */
export interface SpeakerMerge {
  speakerId: string;
  into: string;
}

/**
 * Reads which speakers are put together, as a map from each one to the speaker who stays. Follows
 * chains, and leaves out whatever makes no sense, such as speakers the meeting does not have.
 */
export function readMerges(value: unknown, speakerIds: string[]): Map<string, string> {
  const known = new Set(speakerIds);
  const next = new Map<string, string>();
  for (const merge of Array.isArray(value) ? value : []) {
    const [from, into] = [String(merge?.speakerId), String(merge?.into)];
    if (from !== into && known.has(from) && known.has(into)) next.set(from, into);
  }

  const merges = new Map<string, string>();
  for (const from of next.keys()) {
    const seen = new Set([from]);
    let into = from;
    while (next.has(into)) {
      into = next.get(into)!;
      if (seen.has(into)) break; // In a circle, nobody would stay
      seen.add(into);
    }
    if (!next.has(into)) merges.set(from, into);
  }
  return merges;
}
