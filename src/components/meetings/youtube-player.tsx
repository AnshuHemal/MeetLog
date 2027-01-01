"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

const PLAYER_ORIGIN = "https://www.youtube-nocookie.com";
/** The player only reports after it was greeted, and it does not say when it is ready for that. */
const GREETING_EVERY_MS = 300;
const PLAYING = 1;
const STOPPED = [0, 2]; // At the end, and paused

interface PlayerEvents {
  onTimeChange: (seconds: number) => void;
  onPlayingChange: (isPlaying: boolean) => void;
  onDurationChange: (seconds: number) => void;
}

/** Steers YouTube's own player, and passes on what it reports. */
export function useYouTubePlayer(videoId: string | null, { onTimeChange, onPlayingChange, onDurationChange }: PlayerEvents) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const send = useCallback((message: object) => frameRef.current?.contentWindow?.postMessage(JSON.stringify(message), PLAYER_ORIGIN), []);
  /** Commands from before the player was ready, such as a jump to the moment in the address. Null once it is. */
  const waiting = useRef<object[] | null>([]);
  const hasStarted = useRef(false);
  const command = useCallback(
    (func: string, ...args: unknown[]) => {
      const message = { event: "command", func, args };
      if (waiting.current) waiting.current.push(message);
      else send(message);
    },
    [send],
  );

  useEffect(() => {
    if (!videoId) return;
    const greeting = setInterval(() => send({ event: "listening", id: videoId, channel: "widget" }), GREETING_EVERY_MS);

    const handleMessage = ({ origin, source, data }: MessageEvent) => {
      if (origin !== PLAYER_ORIGIN || source !== frameRef.current?.contentWindow || typeof data !== "string") return;
      clearInterval(greeting);
      waiting.current?.forEach(send);
      waiting.current = null;
      const { info } = JSON.parse(data);
      if (typeof info?.currentTime === "number") onTimeChange(info.currentTime);
      if (info?.duration > 0) onDurationChange(info.duration);
      if (info?.playerState === PLAYING) {
        hasStarted.current = true;
        onPlayingChange(true);
      } else if (STOPPED.includes(info?.playerState)) onPlayingChange(false);
    };
    window.addEventListener("message", handleMessage);
    return () => {
      clearInterval(greeting);
      window.removeEventListener("message", handleMessage);
    };
  }, [videoId, send, onTimeChange, onPlayingChange, onDurationChange]);

  const controls = useMemo(
    () => ({
      play: () => command("playVideo"),
      pause: () => command("pauseVideo"),
      seekTo: (seconds: number) => {
        command("seekTo", seconds, true);
        if (!hasStarted.current) command("pauseVideo"); // The first jump would start the video
      },
      setSpeed: (speed: number) => command("setPlaybackRate", speed),
    }),
    [command],
  );
  return { frameRef, controls };
}

export function YouTubePlayer({ videoId, title, frameRef }: { videoId: string; title: string; frameRef: React.RefObject<HTMLIFrameElement | null> }) {
  return (
    <iframe
      ref={frameRef}
      src={`${PLAYER_ORIGIN}/embed/${videoId}?enablejsapi=1&rel=0&playsinline=1`}
      title={title}
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
      allowFullScreen
      className="size-full rounded-2xl border-0"
    />
  );
}
