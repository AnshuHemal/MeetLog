import { SHARE_CACHE, SHARE_DETAILS_KEY, SHARE_FILE_KEY, SHARE_MAX_AGE_MS } from "@/config/pwa";

export interface SharedRecording {
  title: string;
  link: string | null;
  file: File | null;
}

interface SharedDetails {
  title: string;
  link: string | null;
  fileName: string | null;
  receivedAt: number;
}

/** Hands over what another app shared with MeetLog, once. Returns null when nothing is waiting. */
export async function takeSharedRecording(): Promise<SharedRecording | null> {
  if (!("caches" in window) || !(await caches.has(SHARE_CACHE))) return null;

  try {
    const cache = await caches.open(SHARE_CACHE);
    const details = (await (await cache.match(SHARE_DETAILS_KEY))?.json()) as SharedDetails | undefined;
    if (!details || Date.now() - details.receivedAt > SHARE_MAX_AGE_MS) return null;

    const stored = await cache.match(SHARE_FILE_KEY);
    const blob = await stored?.blob();
    const file = blob && details.fileName ? new File([blob], details.fileName, { type: blob.type }) : null;
    return { title: details.title, link: details.link, file };
  } finally {
    await discardSharedRecording();
  }
}

/** Also called when signing out, so the next person on this device does not receive it. */
export async function discardSharedRecording(): Promise<void> {
  if ("caches" in window) await caches.delete(SHARE_CACHE);
}
