/**
 * Where the recording of a meeting is, as saved in the database:
 * "recording:<workspace ID>/<file>" for a file in our storage. Older ones are in Google Drive.
 */
const STORAGE_PREFIX = "recording:";
const DRIVE_HOST = "drive.google.com";

export const toRecordingAddress = (key: string) => `${STORAGE_PREFIX}${key}`;

/** The name of the file in our storage. Null when it is somewhere else. */
export const getStorageKey = (audioUrl: string) => (audioUrl.startsWith(STORAGE_PREFIX) ? audioUrl.slice(STORAGE_PREFIX.length) : null);

/** The address a player can use. It goes through our server, which checks who is asking. */
export function getRecordingUrl(audioUrl: string, shareToken?: string | null): string {
  const key = getStorageKey(audioUrl);
  if (key) return `/api/recordings/${key}${shareToken ? `?shareToken=${shareToken}` : ""}`;

  if (!audioUrl.includes(DRIVE_HOST)) return audioUrl;
  const fileId = getDriveFileId(audioUrl);
  if (!fileId) return audioUrl;
  return `/api/audio/gdrive?fileId=${fileId}${shareToken ? `&shareToken=${shareToken}` : ""}`;
}

function getDriveFileId(url: string): string | null {
  const inPath = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)?.[1] ?? null;
  return URL.canParse(url) ? new URL(url).searchParams.get("id") || inPath : inPath;
}

/** A video page, not a file that a player could play. */
export const isYouTubeUrl = (url: string) => /(?:youtube\.com|youtu\.be)\//i.test(url);
