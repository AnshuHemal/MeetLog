import { getAudioDurationFromFile } from "@/lib/gdrive-client-upload";
import { toLocalInput } from "./format";

const JUST_SAVED_MS = 10 * 60_000;

/**
 * When a recording may have begun: recorders write their file until the end of the meeting. It is
 * only a guess, because a downloaded file has the time of the download. Null for a file that was
 * saved just now, which says nothing.
 */
export async function suggestStart(file: File): Promise<string | null> {
  if (Date.now() - file.lastModified < JUST_SAVED_MS) return null;
  const durationSeconds = await getAudioDurationFromFile(file);
  return toLocalInput(new Date(file.lastModified - durationSeconds * 1000));
}
