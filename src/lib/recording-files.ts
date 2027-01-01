import { randomUUID } from "crypto";
import axios, { isAxiosError } from "axios";
import { deleteGoogleDriveFile, downloadGoogleDriveFile } from "@/lib/gdrive";
import { deleteFile, readFile, saveFile } from "@/lib/recording-storage";
import { getStorageKey, toRecordingAddress } from "@/lib/recording-url";
import { getYouTubeVideoId } from "@/lib/youtube";

/** Reads, saves and deletes recordings, wherever they are. Older ones are still in Google Drive. */

const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

/** A new name in the storage. The workspace is part of it, which shows who may use the file. */
export function createStorageKey(workspaceId: string, fileName: string): string {
  const extension = fileName.match(/\.([a-z0-9]{2,5})$/i)?.[1].toLowerCase() ?? "mp3";
  return `${workspaceId}/${randomUUID()}.${extension}`;
}

export async function saveRecording(workspaceId: string, content: Buffer): Promise<string> {
  const key = createStorageKey(workspaceId, "recording.mp3");
  await saveFile(key, content, "audio/mpeg");
  return toRecordingAddress(key);
}

export async function downloadRecording(audioUrl: string): Promise<Buffer> {
  const key = getStorageKey(audioUrl);
  if (key) return readFile(key);

  const content = audioUrl.includes("drive.google.com")
    ? await downloadGoogleDriveFile(audioUrl)
    : Buffer.from((await axios.get(audioUrl, { responseType: "arraybuffer", timeout: DOWNLOAD_TIMEOUT_MS })).data);
  if (/^\s*<(!doctype )?html/i.test(content.subarray(0, 64).toString("utf8"))) {
    throw new Error("The address of the recording leads to a web page, not to a recording.");
  }
  return content;
}

/** Fine with files that are gone already. Returns false when it should be tried again later. */
export async function deleteRecording(audioUrl: string, isLastTry = false): Promise<boolean> {
  if (getYouTubeVideoId(audioUrl)) return true; // It stays on YouTube

  const key = getStorageKey(audioUrl);
  try {
    if (key) await deleteFile(key);
    else await deleteGoogleDriveFile(audioUrl);
    return true;
  } catch (error) {
    const reason = isAxiosError(error) ? error.response?.data?.error?.errors?.[0]?.reason : null;
    if (reason === "insufficientFilePermissions") {
      // It belongs to another Google account. Waiting for it would keep the workspace forever.
      console.error(`[RECORDINGS] Has to be deleted by hand in Google Drive: ${audioUrl}`);
      return true;
    }
    if (isLastTry) {
      console.error(`[RECORDINGS] Could not delete ${audioUrl}:`, error instanceof Error ? error.message : error);
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return deleteRecording(audioUrl, true);
  }
}
