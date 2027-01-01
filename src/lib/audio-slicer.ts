import { execFile, spawn } from "child_process";
import { promisify } from "util";
import { writeFile, readFile, mkdir, rm } from "fs/promises";
import { join } from "path";
import os from "os";
import { randomUUID } from "crypto";
import { existsSync } from "fs";
import type { LoudnessAt } from "./transcript-words";

const execFileAsync = promisify(execFile);

// Resolve real filesystem path to ffmpeg binary (handling Next.js bundler /ROOT/ alias)
function getFfmpegPath(): string {
  const binaryName = os.platform() === "win32" ? "ffmpeg.exe" : "ffmpeg";

  // 1. Check direct project node_modules on real disk
  const directPath = join(process.cwd(), "node_modules", "ffmpeg-static", binaryName);
  if (existsSync(directPath)) {
    return directPath;
  }

  // 2. Check parent node_modules (monorepo / production deployment)
  const parentPath = join(process.cwd(), "..", "node_modules", "ffmpeg-static", binaryName);
  if (existsSync(parentPath)) {
    return parentPath;
  }

  // 3. Resolve via require if path exists on disk
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    let staticPath = require("ffmpeg-static");
    if (typeof staticPath === "object" && staticPath?.default) {
      staticPath = staticPath.default;
    }
    if (typeof staticPath === "string" && existsSync(staticPath)) {
      return staticPath;
    }
  } catch {}

  // 4. Fallback to system PATH
  return "ffmpeg";
}

// Constant bitrate, so the length of a chunk can be read from its size (8,000 bytes per second).
const SPEECH_BITRATE = 64_000;

export interface SpeechChunk {
  buffer: Buffer;
  index: number;
  startSeconds: number;
  durationSeconds: number;
}

export interface SpeechChunkOptions {
  /** Preferred chunk length. Chunks are evened out, so the real length is at most this. */
  targetSeconds: number;
  /** Audio repeated at the start of the next chunk, used to line up speakers. */
  overlapSeconds: number;
  /** Recordings up to this length are kept in one piece. */
  maxSingleSeconds: number;
}

/**
 * Plans equally long, overlapping windows. Equal lengths matter because chunks are
 * transcribed in parallel and the job is only as fast as its longest chunk.
 */
export function planSpeechChunks(
  totalSeconds: number,
  { targetSeconds, overlapSeconds, maxSingleSeconds }: SpeechChunkOptions
): Array<{ startSeconds: number; durationSeconds: number }> {
  if (totalSeconds <= maxSingleSeconds) {
    return [{ startSeconds: 0, durationSeconds: totalSeconds }];
  }

  const count = Math.ceil((totalSeconds - overlapSeconds) / (targetSeconds - overlapSeconds));
  const durationSeconds = (totalSeconds + (count - 1) * overlapSeconds) / count;

  return Array.from({ length: count }, (_, i) => ({
    startSeconds: i * (durationSeconds - overlapSeconds),
    durationSeconds,
  }));
}

/**
 * Reads the duration and checks for an audio track. FFmpeg exits with an error when it is
 * given no output file, so the details are read from the error's stderr.
 */
async function probeMedia(filePath: string): Promise<{ durationSeconds: number; hasAudio: boolean; isStereo: boolean }> {
  const stderr = await execFileAsync(getFfmpegPath(), ["-hide_banner", "-i", filePath]).then(
    (result) => String(result.stderr),
    (error) => String(error?.stderr ?? "")
  );
  const duration = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/i);
  return {
    durationSeconds: duration
      ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
      : 0,
    hasAudio: /Stream #\d+:\d+.*Audio:/i.test(stderr),
    isStereo: /Audio:[^\n]*, (stereo|2 channels)/i.test(stderr.slice(stderr.search(/Stream #\d+:\d+.*Audio:/i)).split("\n")[0]),
  };
}

const LEVEL_RATE = 8000;
/** Levels are measured in steps of a twentieth of a second. */
const LEVELS_PER_SECOND = 20;
const SAMPLES_PER_LEVEL = LEVEL_RATE / LEVELS_PER_SECOND;
const SILENCE_DB = -100;
/** From loud speech down to where only the room can be heard. */
const SPEECH_RANGE_DB = 30;
/** One side is clearly the louder one. */
const ONE_SIDED_DB = 10;
/** Each side has to talk alone for this part of the time. */
const MIN_ALONE = 0.03;
const MIN_ONE_SIDED = 0.5;

/** The levels of both channels, read while FFmpeg decodes, because a long recording would not fit into the memory. */
function measureChannels(filePath: string, signal?: AbortSignal): Promise<[number[], number[]]> {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(getFfmpegPath(), ["-hide_banner", "-loglevel", "error", "-i", filePath, "-map", "0:a:0", "-af", "highpass=f=100", "-ac", "2", "-ar", String(LEVEL_RATE), "-f", "s16le", "-"], {
      signal,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const levels: [number[], number[]] = [[], []];
    const sums = [0, 0];
    let samples = 0;
    let rest: Buffer = Buffer.alloc(0);

    ffmpeg.stdout.on("data", (piece: Buffer) => {
      const data = rest.length > 0 ? Buffer.concat([rest, piece]) : piece;
      const end = data.length - (data.length % 4);
      for (let offset = 0; offset < end; offset += 4) {
        sums[0] += (data.readInt16LE(offset) / 32768) ** 2;
        sums[1] += (data.readInt16LE(offset + 2) / 32768) ** 2;
        if (++samples < SAMPLES_PER_LEVEL) continue;
        levels.forEach((list, channel) => list.push(Math.max(SILENCE_DB, 10 * Math.log10(sums[channel] / samples + 1e-12))));
        sums[0] = sums[1] = samples = 0;
      }
      rest = data.subarray(end);
    });
    ffmpeg.on("error", reject);
    ffmpeg.on("close", (code) => (code === 0 ? resolve(levels) : reject(new Error(`FFmpeg ended with code ${code}.`))));
  });
}

const getLoudSpeech = (levels: number[]) => [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.95)] ?? SILENCE_DB;

/**
 * Two people on a channel each, as in a recorded call, can be transcribed without losing anything
 * when they talk at once. In ordinary stereo both channels hear the same, so this finds out which
 * it is. Returns null for ordinary stereo.
 */
export function findSeparateVoices(levels: [number[], number[]]): [LoudnessAt, LoudnessAt] | null {
  const loud = levels.map(getLoudSpeech);
  if (loud.some((level) => level < SILENCE_DB + SPEECH_RANGE_DB)) return null; // A silent channel

  const relative = levels.map((list, channel) => list.map((level) => level - loud[channel]));
  let active = 0;
  const alone = [0, 0];
  relative[0].forEach((left, index) => {
    const right = relative[1][index];
    if (Math.max(left, right) < -SPEECH_RANGE_DB / 2) return;
    active++;
    if (left - right > ONE_SIDED_DB) alone[0]++;
    else if (right - left > ONE_SIDED_DB) alone[1]++;
  });
  const isSeparate = active > 0 && alone.every((count) => count / active >= MIN_ALONE) && (alone[0] + alone[1]) / active >= MIN_ONE_SIDED;
  if (!isSeparate) return null;

  const loudnessOf = (list: number[]): LoudnessAt => (start, end) =>
    Math.max(SILENCE_DB, ...list.slice(Math.floor(start * LEVELS_PER_SECOND), Math.ceil(end * LEVELS_PER_SECOND) + 1));
  return [loudnessOf(relative[0]), loudnessOf(relative[1])];
}

const SPEECH_OUTPUT_ARGS = [
  "-map", "0:a:0",
  "-ac", "1",
  "-ar", "16000",
  "-c:a", "libmp3lame",
  "-b:a", String(SPEECH_BITRATE),
  "-compression_level", "9", // Fastest LAME setting: about 40% quicker at the same size
];
/** The same, with both channels kept apart. */
const STEREO_OUTPUT_ARGS = SPEECH_OUTPUT_ARGS.map((arg, index, all) => (all[index - 1] === "-ac" ? "2" : all[index - 1] === "-b:a" ? String(SPEECH_BITRATE * 2) : arg)).concat("-joint_stereo", "0");

/** Brings quiet voices up to the loud ones, without rumbling. */
const EVEN_OUT = "highpass=f=70,dynaudnorm=f=250:g=15:p=0.9:m=30:s=12";

/** The same speech with every voice about equally loud. */
export async function evenOutVoices(speech: Buffer, signal?: AbortSignal): Promise<Buffer> {
  const tmpDir = join(os.tmpdir(), `meetlog_even_${randomUUID()}`);
  await mkdir(tmpDir, { recursive: true });
  try {
    const [input, output] = [join(tmpDir, "in.mp3"), join(tmpDir, "out.mp3")];
    await writeFile(input, speech);
    await execFileAsync(getFfmpegPath(), ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-af", EVEN_OUT, ...SPEECH_OUTPUT_ARGS, output], { signal });
    return await readFile(output);
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export interface SpeechAudio {
  /** One list of chunks, or two when two people are on a channel each. The lists have the same windows. */
  tracks: SpeechChunk[][];
  totalSeconds: number;
  /** Only with two tracks. */
  loudness: [LoudnessAt, LoudnessAt] | null;
}

/**
 * Turns any audio or video file into speech-ready MP3 chunks. All of them come out of one pass
 * through the source, and video is dropped in it.
 */
export async function splitSpeechAudio(
  media: Buffer,
  options: SpeechChunkOptions,
  signal?: AbortSignal
): Promise<SpeechAudio> {
  const tmpDir = join(os.tmpdir(), `meetlog_speech_${randomUUID()}`);
  await mkdir(tmpDir, { recursive: true });

  const runFfmpeg = (args: string[]) =>
    execFileAsync(getFfmpegPath(), ["-hide_banner", "-loglevel", "error", "-y", ...args], { signal });

  const split = async (inputPath: string, totalSeconds: number, channels: (number | null)[]) => {
    const plan = planSpeechChunks(totalSeconds, options);
    const outputPath = (track: number, i: number) => join(tmpDir, `chunk_${track}_${i}.mp3`);

    await runFfmpeg([
      "-i", inputPath,
      ...channels.flatMap((channel, track) =>
        plan.flatMap((part, i) => [
          ...SPEECH_OUTPUT_ARGS,
          ...(channel === null ? [] : ["-af", `pan=mono|c0=c${channel}`]),
          "-ss", part.startSeconds.toFixed(3),
          // The last chunk runs to the real end of the file, so a wrong duration cannot drop audio.
          ...(i < plan.length - 1 ? ["-t", part.durationSeconds.toFixed(3)] : []),
          outputPath(track, i),
        ])
      ),
    ]);

    return Promise.all(
      channels.map((_, track) =>
        Promise.all(
          plan.map(async (part, index): Promise<SpeechChunk> => {
            const buffer = await readFile(outputPath(track, index));
            return {
              buffer,
              index,
              startSeconds: part.startSeconds,
              durationSeconds: (buffer.length * 8) / SPEECH_BITRATE,
            };
          })
        )
      )
    );
  };

  try {
    const sourcePath = join(tmpDir, "source");
    await writeFile(sourcePath, media);

    const source = await probeMedia(sourcePath);
    if (!source.hasAudio) {
      throw new Error(
        "The uploaded file does not contain an audio track. Please upload a recording with spoken dialogue."
      );
    }
    const loudness = source.isStereo ? findSeparateVoices(await measureChannels(sourcePath, signal)) : null;
    const channels = loudness ? [0, 1] : [null];

    if (source.durationSeconds > 0) {
      const tracks = await split(sourcePath, source.durationSeconds, channels);
      const last = tracks[0][tracks[0].length - 1];
      const actualSeconds = last.startSeconds + last.durationSeconds;
      if (Math.abs(actualSeconds - source.durationSeconds) <= 5) {
        return { tracks, totalSeconds: actualSeconds, loudness };
      }
    }

    // Browser recordings carry no duration and some MP3 headers report a wrong one.
    // Re-encoding the file once gives a length that can be trusted.
    const normalizedPath = join(tmpDir, "normalized.mp3");
    await runFfmpeg(["-i", sourcePath, ...(loudness ? STEREO_OUTPUT_ARGS : SPEECH_OUTPUT_ARGS), normalizedPath]);
    const { durationSeconds } = await probeMedia(normalizedPath);
    return { tracks: await split(normalizedPath, durationSeconds, channels), totalSeconds: durationSeconds, loudness };
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
