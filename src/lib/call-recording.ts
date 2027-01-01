"use client";

/**
 * Sound for a recording. In a call, the microphone is on the left channel and the computer on the
 * right one. The server transcribes them apart, so nothing gets lost when both sides talk at once.
 */
export type RecordingMode = "room" | "call";

export interface RecordingSound {
  /** What is recorded. */
  stream: MediaStream;
  /** Whether anything can be heard right now: from the microphone, and in a call from the other side. */
  isHeard: () => boolean[];
  /** Runs when the person stops sharing the sound of the computer. */
  onSharingEnded: (listener: () => void) => void;
  stop: () => void;
}

/** The person chose a window or tab without its sound. */
export class NoComputerSoundError extends Error {}

/** Only browsers on a computer can share its sound. */
export const canRecordCalls = () =>
  typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function" && !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

/**
 * The filters of the browser are made for phone calls with one person. They take quiet voices, people
 * farther away and everything from a loudspeaker for noise. Only the level is evened out.
 */
const ROOM_MICROPHONE: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: true };
/** In a call the other side has a track of its own, so the microphone should not hear it from the loudspeaker too. */
const CALL_MICROPHONE: MediaTrackConstraints = { ...ROOM_MICROPHONE, echoCancellation: true };

/** Options that not every browser knows yet, and TypeScript neither. */
const SCREEN_OPTIONS = {
  video: { width: 320, height: 180, frameRate: 1 }, // Browsers do not share sound without a picture. It is not recorded
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
  systemAudio: "include",
  selfBrowserSurface: "exclude",
  surfaceSwitching: "include",
} as DisplayMediaStreamOptions;

const stopAll = (...streams: MediaStream[]) => streams.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));

/** Below this, there is no voice: about -60 dB. */
const QUIETEST_VOICE = 0.001;

function listenTo(context: AudioContext, source: AudioNode): () => boolean {
  const analyser = new AnalyserNode(context, { fftSize: 2048 });
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return () => {
    analyser.getFloatTimeDomainData(samples);
    return samples.some((sample) => Math.abs(sample) > QUIETEST_VOICE);
  };
}

export async function openSound(mode: RecordingMode): Promise<RecordingSound> {
  if (mode === "room") {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: ROOM_MICROPHONE });
    const context = new AudioContext();
    const isHeard = listenTo(context, context.createMediaStreamSource(stream));
    return {
      stream,
      isHeard: () => [isHeard()],
      onSharingEnded: () => {},
      stop: () => {
        stopAll(stream);
        void context.close();
      },
    };
  }

  // First, because browsers only ask for it right after a click
  const computer = await navigator.mediaDevices.getDisplayMedia(SCREEN_OPTIONS);
  if (computer.getAudioTracks().length === 0) {
    stopAll(computer);
    throw new NoComputerSoundError();
  }
  const microphone = await navigator.mediaDevices.getUserMedia({ audio: CALL_MICROPHONE }).catch((error) => {
    stopAll(computer);
    throw error;
  });

  const context = new AudioContext();
  const channels = context.createChannelMerger(2);
  const isHeard = [microphone, computer].map((stream, channel) => {
    const mono = new GainNode(context, { channelCount: 1, channelCountMode: "explicit" });
    context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(mono).connect(channels, 0, channel);
    return listenTo(context, mono);
  });
  const output = new MediaStreamAudioDestinationNode(context, { channelCount: 2 });
  channels.connect(output);
  await context.resume();

  return {
    stream: output.stream,
    isHeard: () => isHeard.map((isSideHeard) => isSideHeard()),
    onSharingEnded: (listener) => computer.getTracks().forEach((track) => track.addEventListener("ended", listener, { once: true })),
    stop: () => {
      stopAll(microphone, computer, output.stream);
      void context.close();
    },
  };
}
