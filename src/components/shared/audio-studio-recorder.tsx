"use client";

import { useState, useRef, useEffect, useSyncExternalStore } from "react";
import { Headphones, Mic, Square, Pause, Play, RotateCcw, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLeaveWarning } from "@/hooks/use-leave-warning";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { canRecordCalls, NoComputerSoundError, openSound, type RecordingMode, type RecordingSound } from "@/lib/call-recording";
import { cn } from "@/lib/utils";

interface AudioStudioRecorderProps {
  onRecordingComplete: (recordedFile: File, startedAt: Date) => void;
  disabled?: boolean;
  /** Tells the page when leaving would lose a recording. */
  onCapturingChange?: (isCapturing: boolean) => void;
}

/** Chrome and Firefox record WebM. iPhones record MP4, and must not be labelled as WebM. */
const RECORDING_FORMATS = [
  { mimeType: "audio/webm;codecs=opus", type: "audio/webm", extension: "webm" },
  { mimeType: "audio/mp4", type: "audio/mp4", extension: "m4a" },
  { mimeType: "audio/webm", type: "audio/webm", extension: "webm" },
];

/** Enough for speech on two channels. */
const BITS_PER_SECOND = 128_000;

const MODES = [
  { value: "room", icon: Mic, name: "In one room", about: "Records your microphone. Put the device between everybody." },
  { value: "call", icon: Headphones, name: "Online call", about: "Records you and the other side separately. That keeps the words when you talk at once." },
] as const;

/** So long nobody has to say anything. */
const SILENCE_WARNING_SECONDS = 20;
const SILENCE_WARNINGS = [
  "Nothing can be heard from your microphone. Is it muted, or is another one selected?",
  "Nothing can be heard from the other side. If somebody is talking, stop, start again and turn on the switch for the audio.",
];

const neverChanges = () => () => {};

function formatTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

export function AudioStudioRecorder({
  onRecordingComplete,
  disabled = false,
  onCapturingChange,
}: AudioStudioRecorderProps) {
  const [recordingState, setRecordingState] = useState<"idle" | "recording" | "paused" | "stopped">("idle");
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");
  const [mode, setMode] = useState<RecordingMode>("room");
  const hasCallMode = useSyncExternalStore(neverChanges, canRecordCalls, () => false);
  /** Which side has been silent for a while: 0 is the microphone, 1 the computer. */
  const [silentSide, setSilentSide] = useState(-1);
  const hasHeardOthers = useRef(false);
  /** When the running stretch began, and the seconds before it. Counting ticks would be wrong while the tab is in the background. */
  const clockRef = useRef({ since: 0, before: 0 });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const soundRef = useRef<RecordingSound | null>(null);

  const isCapturing = recordingState === "recording" || recordingState === "paused";
  useWakeLock(isCapturing);
  useLeaveWarning(isCapturing, "Leave this page and lose the recording?");

  useEffect(() => {
    onCapturingChange?.(isCapturing);
  }, [isCapturing, onCapturingChange]);

  useEffect(() => {
    if (recordingState === "recording") {
      const clock = clockRef.current;
      clock.since = Date.now();
      const getSeconds = () => clock.before + (Date.now() - clock.since) / 1000;
      const timer = setInterval(() => setTimerSeconds(getSeconds()), 500);
      timerIntervalRef.current = timer;
      return () => {
        clearInterval(timer);
        clock.before = getSeconds();
      };
    } else {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    }

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [recordingState]);

  // A muted side would only be noticed after the meeting, when its words are missing
  useEffect(() => {
    if (recordingState !== "recording") return;
    const silentFor: number[] = [];
    const timer = setInterval(() => {
      soundRef.current?.isHeard().forEach((isHeard, side) => {
        const hasOnlyListened = side === 1 && hasHeardOthers.current; // It was there before, so the sharing works
        if (side === 1 && isHeard) hasHeardOthers.current = true;
        silentFor[side] = isHeard || hasOnlyListened ? 0 : (silentFor[side] ?? 0) + 0.25;
      });
      setSilentSide(silentFor.findIndex((seconds) => seconds >= SILENCE_WARNING_SECONDS));
    }, 250);
    return () => {
      clearInterval(timer);
      setSilentSide(-1);
    };
  }, [recordingState]);

  useEffect(() => {
    return () => {
      stopCanvasAnimation();
      cleanupAudioNodes();
    };
  }, []);

  function stopCanvasAnimation() {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  }

  function cleanupAudioNodes() {
    soundRef.current?.stop();
    soundRef.current = null;
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
  }

  function startCanvasVisualizer(stream: MediaStream) {
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx = new AudioContextClass();
      audioContextRef.current = audioCtx;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      analyserRef.current = analyser;

      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const draw = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        animFrameRef.current = requestAnimationFrame(draw);

        analyser.getByteFrequencyData(dataArray);

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const barWidth = (canvas.width / bufferLength) - 2;
        let x = 0;

        for (let i = 0; i < bufferLength; i++) {
          const barHeight = (dataArray[i] / 255) * canvas.height * 0.85;

          const gradient = ctx.createLinearGradient(0, canvas.height, 0, 0);
          gradient.addColorStop(0, "rgba(59, 130, 246, 0.4)");
          gradient.addColorStop(0.5, "rgba(147, 51, 234, 0.8)");
          gradient.addColorStop(1, "rgba(236, 72, 153, 1)");

          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.roundRect(x, canvas.height - barHeight, barWidth, Math.max(barHeight, 4), 4);
          ctx.fill();

          x += barWidth + 2;
        }
      };

      draw();
    } catch (err) {
      console.error("Canvas Visualizer Init Error:", err);
    }
  }

  async function startRecording() {
    try {
      setErrorMessage("");
      audioChunksRef.current = [];

      const sound = await openSound(mode);
      soundRef.current = sound;
      const { stream } = sound;

      const format = RECORDING_FORMATS.find(({ mimeType }) => MediaRecorder.isTypeSupported(mimeType));
      const mediaRecorder = new MediaRecorder(stream, { audioBitsPerSecond: BITS_PER_SECOND, ...(format && { mimeType: format.mimeType }) });
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      const startedAt = new Date();
      mediaRecorder.onstop = () => {
        stopCanvasAnimation();
        cleanupAudioNodes();

        const { type, extension } = format ?? RECORDING_FORMATS[0];
        const audioBlob = new Blob(audioChunksRef.current, { type });
        const nowStr = new Date().toISOString().replace(/[:.]/g, "-");
        const file = new File([audioBlob], `Studio_Recording_${nowStr}.${extension}`, { type });

        setRecordingState("stopped");
        onRecordingComplete(file, startedAt);
      };

      // The call is over. Without the other side, going on would lose its words
      sound.onSharingEnded(() => mediaRecorder.state !== "inactive" && mediaRecorder.stop());

      mediaRecorder.start(250);
      clockRef.current.before = 0;
      hasHeardOthers.current = false;
      setRecordingState("recording");
      setTimerSeconds(0);

      startCanvasVisualizer(stream);
    } catch (err: any) {
      cleanupAudioNodes();
      if (err instanceof NoComputerSoundError) {
        setErrorMessage("The sound was not shared. Start again, choose the tab or the screen of the call, and turn on the switch for its audio.");
        return;
      }
      if (mode === "call" && err.name === "NotAllowedError") {
        setErrorMessage("Nothing was shared, or the microphone is blocked. Start again, choose the tab or the screen of the call, and allow the microphone.");
        return;
      }
      console.error("Microphone access error:", err);
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        setErrorMessage("Microphone access was denied by your browser settings.");
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        setErrorMessage("No microphone hardware device was detected on your system.");
      } else {
        setErrorMessage(err.message || "Could not start microphone recording.");
      }
    }
  }

  function pauseRecording() {
    if (mediaRecorderRef.current && recordingState === "recording") {
      mediaRecorderRef.current.pause();
      setRecordingState("paused");
    }
  }

  function resumeRecording() {
    if (mediaRecorderRef.current && recordingState === "paused") {
      mediaRecorderRef.current.resume();
      setRecordingState("recording");
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && (recordingState === "recording" || recordingState === "paused")) {
      mediaRecorderRef.current.stop();
    }
  }

  function resetRecorder() {
    stopCanvasAnimation();
    cleanupAudioNodes();
    setRecordingState("idle");
    setTimerSeconds(0);
    setErrorMessage("");
    audioChunksRef.current = [];
  }

  return (
    <div className="flex flex-col items-center justify-center border-2 border-dashed border-primary/30 rounded-2xl p-4 sm:p-8 bg-card/80 shadow-xs space-y-6 relative overflow-hidden">
      
      <div className="flex items-center justify-between w-full">
        <div className="flex items-center gap-2">
          <div className={`size-3 rounded-full ${recordingState === "recording" ? "bg-red-500 animate-ping" : "bg-muted-foreground"}`} />
          <span className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
            {recordingState === "idle" && "Studio Voice Recorder"}
            {recordingState === "recording" && "Live Studio Recording"}
            {recordingState === "paused" && "Recording Paused"}
            {recordingState === "stopped" && "Recording Complete"}
          </span>
        </div>

        <div className="text-xl font-extrabold font-mono text-foreground tracking-widest bg-muted/40 px-3 py-1 rounded-lg border border-border shadow-3xs">
          {formatTimer(timerSeconds)}
        </div>
      </div>

      {recordingState === "idle" && hasCallMode && (
        <div role="radiogroup" aria-label="What to record" className="grid w-full gap-2 sm:grid-cols-2">
          {MODES.map(({ value, icon: Icon, name, about }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              disabled={disabled}
              onClick={() => {
                setMode(value);
                setErrorMessage("");
              }}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                mode === value ? "border-primary bg-primary/5" : "border-border bg-background/60 hover:bg-muted/50",
              )}
            >
              <Icon className={cn("mt-0.5 size-4 shrink-0", mode === value ? "text-primary" : "text-muted-foreground")} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">{name}</span>
                <span className="block text-xs leading-5 text-muted-foreground">{about}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="w-full h-36 bg-background/90 border border-border rounded-xl flex items-center justify-center p-2 overflow-hidden relative shadow-inner">
        {recordingState === "idle" && (
          <div className="flex flex-col items-center justify-center text-center space-y-2">
            <Mic className="size-8 text-primary/40 animate-pulse" />
            <p className="max-w-sm text-xs font-semibold text-muted-foreground">
              {mode === "call"
                ? "Join the call first. Then start here, choose its tab or your whole screen, and turn on the switch for the audio. Headphones give the best result."
                : "Start recording to capture audio directly from your microphone"}
            </p>
          </div>
        )}

        <canvas
          ref={canvasRef}
          width={600}
          height={140}
          className={`w-full h-full ${recordingState === "idle" ? "hidden" : "block"}`}
        />
      </div>

      {errorMessage && (
        <div className="p-4 rounded-xl border border-destructive/30 bg-destructive/5 text-xs text-foreground space-y-3 w-full animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-destructive font-bold">
              <AlertCircle className="size-4 shrink-0" />
              <span>{mode === "call" ? "Recording did not start" : "Microphone Access Required"}</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={startRecording}
              className="h-7 text-xs font-bold gap-1 cursor-pointer border-destructive/40 text-destructive hover:bg-destructive/10"
            >
              <RotateCcw className="size-3" />
              <span>Try Again</span>
            </Button>
          </div>

          {mode === "call" ? (
            <p className="leading-relaxed text-muted-foreground">{errorMessage}</p>
          ) : (
            <>
              <p className="text-muted-foreground leading-relaxed">
                Your browser blocked microphone access. Follow these 2 quick steps to enable recording:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-medium bg-background/60 p-2.5 rounded-lg border border-border">
                <div className="flex items-center gap-2">
                  <span className="flex size-4 items-center justify-center rounded-full bg-primary/20 text-primary text-[9px] font-bold">1</span>
                  <span>Open this site&apos;s settings in your browser</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="flex size-4 items-center justify-center rounded-full bg-primary/20 text-primary text-[9px] font-bold">2</span>
                  <span>Set Microphone to <strong>Allow</strong>, then Try Again</span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {silentSide >= 0 && (
        <p role="alert" className="flex w-full items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {SILENCE_WARNINGS[silentSide]}
        </p>
      )}

      {isCapturing && (
        <p className="hidden text-center text-xs text-muted-foreground pointer-coarse:block">
          Keep MeetLog open while recording. Your screen stays on.
        </p>
      )}

      <div className="flex items-center gap-4">
        {recordingState === "idle" && (
          <Button
            type="button"
            onClick={startRecording}
            disabled={disabled}
            className="h-11 px-6 font-extrabold gap-2 rounded-xl bg-red-500 hover:bg-red-600 text-white shadow-md cursor-pointer"
          >
            <Mic className="size-4 animate-pulse" />
            <span>Start Studio Record</span>
          </Button>
        )}

        {recordingState === "recording" && (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={pauseRecording}
              className="h-10 px-4 font-bold gap-1.5 cursor-pointer"
            >
              <Pause className="size-4" />
              <span>Pause</span>
            </Button>

            <Button
              type="button"
              onClick={stopRecording}
              className="h-10 px-5 font-extrabold gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md cursor-pointer"
            >
              <Square className="size-4" />
              <span>Stop & Process</span>
            </Button>
          </>
        )}

        {recordingState === "paused" && (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={resumeRecording}
              className="h-10 px-4 font-bold gap-1.5 cursor-pointer"
            >
              <Play className="size-4" />
              <span>Resume</span>
            </Button>

            <Button
              type="button"
              onClick={stopRecording}
              className="h-10 px-5 font-extrabold gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md cursor-pointer"
            >
              <Square className="size-4" />
              <span>Stop & Process</span>
            </Button>
          </>
        )}

        {recordingState === "stopped" && (
          <Button
            type="button"
            variant="outline"
            onClick={resetRecorder}
            className="h-10 px-4 font-bold gap-1.5 cursor-pointer"
          >
            <RotateCcw className="size-4" />
            <span>Record Again</span>
          </Button>
        )}
      </div>

    </div>
  );
}
