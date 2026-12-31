const DRIVE_HOST = "drive.google.com";

/** The address a player can use. Recordings in Google Drive go through our server, which checks who is asking. */
export function getRecordingUrl(audioUrl: string, shareToken?: string | null): string {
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
