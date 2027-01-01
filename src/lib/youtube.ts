/** Links to YouTube. The video stays there: Gemini reads it, and the meeting page plays it in YouTube's own player. */

const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com", "youtu.be"]);

/** The ID of the video, such as "jNQXAC9IVRw". Null when the link does not lead to a video on YouTube. */
export function getYouTubeVideoId(link: string): string | null {
  if (!URL.canParse(link)) return null;
  const { protocol, hostname, pathname, searchParams } = new URL(link);
  if (!/^https?:$/.test(protocol) || !HOSTS.has(hostname)) return null;

  const id = hostname === "youtu.be" ? pathname.slice(1).split("/")[0] : (searchParams.get("v") ?? pathname.match(/^\/(?:live|shorts|embed|v)\/([^/]+)/)?.[1]);
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/** How a video is saved as the recording of a meeting: always the same form, without extras such as a playlist. */
export const toYouTubeUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`;
