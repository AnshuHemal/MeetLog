"use client";

import { createContext, useContext, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { FileText, Pause, Play, RotateCcw, RotateCw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Quotes } from "@/lib/minutes/types";
import { formatSecondsToTime } from "@/lib/time-utils";
import { cn } from "@/lib/utils";
import type { MinutesMeeting } from "./minutes-page";

const SKIP_SECONDS = 10;

interface PlayerState {
  /** The moment that was chosen last. */
  moment: number | null;
  isPlaying: boolean;
  play: (seconds: number) => void;
  meetingHref: string;
  canPlay: boolean;
}

const PlayerContext = createContext<PlayerState | null>(null);

export function usePlayer(): PlayerState {
  const player = useContext(PlayerContext);
  if (!player) throw new Error("usePlayer must be used inside MomentPlayer");
  return player;
}

/** The same moment in the transcript. */
const getMomentHref = (meetingHref: string, seconds: number) => `${meetingHref}?t=${Math.floor(seconds)}`;

interface MomentPlayerProps {
  meeting: MinutesMeeting;
  recordingUrl: string | null;
  quotes: Quotes;
  children: React.ReactNode;
}

/** Plays the moment a point comes from, in a bar below the page. */
export function MomentPlayer({ meeting, recordingUrl, quotes, children }: MomentPlayerProps) {
  const audio = useRef<HTMLAudioElement>(null);
  const [moment, setMoment] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);

  const player = useMemo<PlayerState>(
    () => ({
      moment,
      isPlaying,
      canPlay: recordingUrl !== null,
      meetingHref: meeting.href,
      play: (seconds) => {
        const element = audio.current;
        if (!element) return;
        if (seconds === moment && isPlaying) return element.pause();
        if (seconds !== moment) {
          setMoment(seconds);
          setTime(seconds);
          const jump = () => {
            element.currentTime = seconds;
          };
          if (element.readyState >= HTMLMediaElement.HAVE_METADATA) jump();
          else element.addEventListener("loadedmetadata", jump, { once: true });
        }
        void element.play().catch(() => {}); // A recording that cannot be loaded reports it as an error event
      },
    }),
    [moment, isPlaying, recordingUrl, meeting.href],
  );

  const skip = (seconds: number) => {
    if (audio.current) audio.current.currentTime = Math.max(0, audio.current.currentTime + seconds);
  };
  const quote = moment === null ? undefined : quotes[moment];

  return (
    <PlayerContext value={player}>
      <div className="@container/page min-h-0 flex-1 overflow-y-auto">{children}</div>

      {recordingUrl && (
        <audio
          ref={audio}
          src={recordingUrl}
          preload="none"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onError={() => {
            if (moment === null) return;
            setIsPlaying(false);
            toast.error("The recording could not be played. Please check your connection and try again.");
          }}
        />
      )}

      <AnimatePresence>
        {moment !== null && (
          <motion.section
            aria-label="Recording"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="shrink-0 overflow-hidden border-t border-border bg-card"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2 px-4 py-3 sm:gap-x-4 sm:px-6">
              <div className="flex shrink-0 items-center gap-1">
                <Button size="icon" aria-label={isPlaying ? "Pause" : "Play"} onClick={() => player.play(moment)} className="size-10 rounded-full">
                  {isPlaying ? <Pause className="fill-current" /> : <Play className="fill-current" />}
                </Button>
                <Button variant="ghost" size="icon" aria-label={`Back ${SKIP_SECONDS} seconds`} onClick={() => skip(-SKIP_SECONDS)} className="size-10 text-muted-foreground">
                  <RotateCcw />
                </Button>
                <Button variant="ghost" size="icon" aria-label={`Forward ${SKIP_SECONDS} seconds`} onClick={() => skip(SKIP_SECONDS)} className="size-10 text-muted-foreground">
                  <RotateCw />
                </Button>
                <span className="px-1 text-sm tabular-nums text-muted-foreground">{formatSecondsToTime(time)}</span>
              </div>
              <p className="order-last line-clamp-2 min-w-0 basis-full text-sm text-foreground sm:order-none sm:flex-1 sm:basis-0">
                {quote && (
                  <>
                    <span className="font-semibold">{quote.speaker}:</span> “{quote.text}”
                  </>
                )}
              </p>
              <div className="ml-auto flex shrink-0 items-center gap-1">
                <Button variant="outline" size="sm" asChild className="h-10 md:h-8">
                  <Link href={getMomentHref(meeting.href, moment)} aria-label="Open in transcript">
                    <FileText className="sm:hidden" /> <span className="hidden sm:inline">Open in transcript</span>
                  </Link>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Close the player"
                  onClick={() => {
                    audio.current?.pause();
                    setMoment(null);
                  }}
                  className="size-10 text-muted-foreground md:size-9"
                >
                  <X />
                </Button>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </PlayerContext>
  );
}

/** Starts the recording at the moment in which a point was said. */
export function PlayMoment({ seconds, text }: { seconds: number; text: string }) {
  const player = usePlayer();
  const isOn = player.moment === seconds && player.isPlaying;
  const time = formatSecondsToTime(seconds);
  const className = cn(
    "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium tabular-nums outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:h-9 pointer-coarse:px-3",
    isOn ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-primary",
  );
  const Icon = isOn ? Pause : Play;
  const content = (
    <>
      <Icon className="size-3 fill-current" /> {time}
    </>
  );

  // A video on another website is played on the page of the meeting
  if (!player.canPlay) return <Link href={getMomentHref(player.meetingHref, seconds)} aria-label={`Watch at ${time}: ${text}`} className={className}>{content}</Link>;
  return (
    <button type="button" aria-label={`${isOn ? "Pause" : "Listen"} at ${time}: ${text}`} onClick={() => player.play(seconds)} className={cn(className, "cursor-pointer")}>
      {content}
    </button>
  );
}
