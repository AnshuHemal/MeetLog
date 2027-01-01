import { execFile } from "child_process";
import { promisify } from "util";
import { writeFile, readFile, mkdir, rm } from "fs/promises";
import { join } from "path";
import os from "os";
import { randomUUID } from "crypto";
import { existsSync } from "fs";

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
async function probeMedia(filePath: string): Promise<{ durationSeconds: number; hasAudio: boolean }> {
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
  };
}

const SPEECH_OUTPUT_ARGS = [
  "-map", "0:a:0",
  "-ac", "1",
  "-ar", "16000",
  "-c:a", "libmp3lame",
  "-b:a", String(SPEECH_BITRATE),
  "-compression_level", "9", // Fastest LAME setting: about 40% quicker at the same size
];

/**
 * Turns any audio or video file into speech-ready MP3 chunks. The source is decoded only
 * once, however many chunks come out, and video is dropped in the same pass.
 */
export async function splitSpeechAudio(
  media: Buffer,
  options: SpeechChunkOptions,
  signal?: AbortSignal
): Promise<{ chunks: SpeechChunk[]; totalSeconds: number }> {
  const tmpDir = join(os.tmpdir(), `meetlog_speech_${randomUUID()}`);
  await mkdir(tmpDir, { recursive: true });

  const runFfmpeg = (args: string[]) =>
    execFileAsync(getFfmpegPath(), ["-hide_banner", "-loglevel", "error", "-y", ...args], { signal });

  const split = async (inputPath: string, totalSeconds: number) => {
    const plan = planSpeechChunks(totalSeconds, options);
    const outputPath = (i: number) => join(tmpDir, `chunk_${i}.mp3`);

    await runFfmpeg([
      "-i", inputPath,
      ...plan.flatMap((part, i) => [
        ...SPEECH_OUTPUT_ARGS,
        "-ss", part.startSeconds.toFixed(3),
        // The last chunk runs to the real end of the file, so a wrong duration cannot drop audio.
        ...(i < plan.length - 1 ? ["-t", part.durationSeconds.toFixed(3)] : []),
        outputPath(i),
      ]),
    ]);

    return Promise.all(
      plan.map(async (part, index): Promise<SpeechChunk> => {
        const buffer = await readFile(outputPath(index));
        return {
          buffer,
          index,
          startSeconds: part.startSeconds,
          durationSeconds: (buffer.length * 8) / SPEECH_BITRATE,
        };
      })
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

    if (source.durationSeconds > 0) {
      const chunks = await split(sourcePath, source.durationSeconds);
      const last = chunks[chunks.length - 1];
      const actualSeconds = last.startSeconds + last.durationSeconds;
      if (Math.abs(actualSeconds - source.durationSeconds) <= 5) {
        return { chunks, totalSeconds: actualSeconds };
      }
    }

    // Browser recordings carry no duration and some MP3 headers report a wrong one.
    // Re-encoding the file once gives a length that can be trusted.
    const normalizedPath = join(tmpDir, "normalized.mp3");
    await runFfmpeg(["-i", sourcePath, ...SPEECH_OUTPUT_ARGS, normalizedPath]);
    const { durationSeconds } = await probeMedia(normalizedPath);
    return { chunks: await split(normalizedPath, durationSeconds), totalSeconds: durationSeconds };
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
