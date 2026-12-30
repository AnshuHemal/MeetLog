import { useEffect, useRef } from "react";

interface MediaSessionOptions {
  title: string;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSkipBackward: () => void;
  onSkipForward: () => void;
}

/** Shows the meeting on the lock screen and in the notification area, with working buttons. */
export function useMediaSession({ title, isPlaying, onTogglePlay, onSkipBackward, onSkipForward }: MediaSessionOptions): void {
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist: "MeetLog",
      artwork: [{ src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png" }],
    });
    return () => {
      navigator.mediaSession.metadata = null;
    };
  }, [title]);

  useEffect(() => {
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }, [isPlaying]);

  // The callbacks change on every render, so the phone's buttons call the latest ones.
  const callbacks = useRef({ onTogglePlay, onSkipBackward, onSkipForward });
  useEffect(() => {
    callbacks.current = { onTogglePlay, onSkipBackward, onSkipForward };
  });

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const handlers: [MediaSessionAction, () => void][] = [
      ["play", () => callbacks.current.onTogglePlay()],
      ["pause", () => callbacks.current.onTogglePlay()],
      ["seekbackward", () => callbacks.current.onSkipBackward()],
      ["seekforward", () => callbacks.current.onSkipForward()],
    ];
    handlers.forEach(([action, handler]) => navigator.mediaSession.setActionHandler(action, handler));
    return () => handlers.forEach(([action]) => navigator.mediaSession.setActionHandler(action, null));
  }, []);
}
