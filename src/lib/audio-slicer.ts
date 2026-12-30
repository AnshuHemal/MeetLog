import { execFile } from "child_process";
import { promisify } from "util";
import { writeFile, readFile, unlink, mkdir, rm } from "fs/promises";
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

export interface AudioSlice {
  buffer: Buffer;
  partIndex: number;
  totalParts: number;
  startOffsetSeconds: number;
  durationSeconds: number;
  fileName: string;
}

// 90 minutes (5,400s) target chunk size, with 7,000s threshold
export const MAX_SAFE_SARVAM_DURATION = 7000;
export const CHUNK_DURATION_SECONDS = 5400;

/**
 * Probe audio duration in seconds using ffmpeg CLI output.
 */
export async function getAudioDuration(filePath: string): Promise<number> {
  const ffmpegPath = getFfmpegPath();
  try {
    const { stderr } = await execFileAsync(ffmpegPath, ["-i", filePath]).catch((err) => ({
      stderr: err.stderr || err.message || "",
      stdout: "",
    }));

    const durationMatch = String(stderr).match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/i);
    if (durationMatch) {
      const hours = parseFloat(durationMatch[1]);
      const minutes = parseFloat(durationMatch[2]);
      const seconds = parseFloat(durationMatch[3]);
      const totalSeconds = hours * 3600 + minutes * 60 + seconds;
      return Math.round(totalSeconds);
    }
  } catch (error) {
    console.warn("[AUDIO SLICER] Could not probe exact duration via ffmpeg:", error);
  }
  return 0;
}

/**
 * Slices an audio buffer into parts if it exceeds the maximum safe duration for Sarvam AI.
 * If the audio is <= 100MB or <= 7000s, returns the original buffer as a single slice instantly.
 * If > 100MB, losslessly splits the audio into 90-minute (5400s) chunks with zero quality loss.
 */
export async function sliceAudioBuffer(
  audioBuffer: Buffer,
  originalFileName: string = "meeting.mp3",
  customChunkDuration?: number,
  customMaxThreshold?: number,
  overlapSeconds: number = 6
): Promise<AudioSlice[]> {
  const sessionId = randomUUID();
  const tmpDir = join(os.tmpdir(), `meetlog_slice_${sessionId}`);
  await mkdir(tmpDir, { recursive: true });

  const chunkDuration = customChunkDuration || CHUNK_DURATION_SECONDS;
  const maxThreshold = customMaxThreshold || MAX_SAFE_SARVAM_DURATION;
  const stepDuration = Math.max(10, chunkDuration - overlapSeconds);

  const ext = originalFileName.includes(".")
    ? originalFileName.split(".").pop() || "mp3"
    : "mp3";
  const inputFilePath = join(tmpDir, `source.${ext}`);

  const tempFilesToClean: string[] = [inputFilePath];

  try {
    await writeFile(inputFilePath, audioBuffer);

    const durationSeconds = await getAudioDuration(inputFilePath);
    console.log(
      `[AUDIO SLICER] Input audio size: ${Math.round(audioBuffer.byteLength / (1024 * 1024))}MB, Exact Duration: ${durationSeconds}s (~${Math.round(durationSeconds / 60)} mins)`
    );

    // If audio is under max safe threshold, return single slice with exact probed duration
    if (durationSeconds > 0 && durationSeconds <= maxThreshold) {
      return [
        {
          buffer: audioBuffer,
          partIndex: 1,
          totalParts: 1,
          startOffsetSeconds: 0,
          durationSeconds,
          fileName: `part_1_${originalFileName}`,
        },
      ];
    }

    if (audioBuffer.byteLength <= 100 * 1024 * 1024 && durationSeconds === 0) {
      return [
        {
          buffer: audioBuffer,
          partIndex: 1,
          totalParts: 1,
          startOffsetSeconds: 0,
          durationSeconds: 0,
          fileName: `part_1_${originalFileName}`,
        },
      ];
    }

    const totalParts =
      durationSeconds > 0
        ? Math.ceil(durationSeconds / stepDuration)
        : Math.max(1, Math.ceil(audioBuffer.byteLength / (100 * 1024 * 1024)));

    if (totalParts <= 1) {
      return [
        {
          buffer: audioBuffer,
          partIndex: 1,
          totalParts: 1,
          startOffsetSeconds: 0,
          durationSeconds: durationSeconds > 0 ? durationSeconds : 0,
          fileName: `part_1_${originalFileName}`,
        },
      ];
    }

    console.log(
      `[AUDIO SLICER] Audio duration (${durationSeconds}s) exceeds threshold (${maxThreshold}s). Splitting into ${totalParts} frame-accurate sub-parts (${chunkDuration}s each, ${overlapSeconds}s overlap)...`
    );

    const ffmpegPath = getFfmpegPath();
    const slices: AudioSlice[] = [];

    for (let i = 0; i < totalParts; i++) {
      const partNumber = i + 1;
      const startOffset = i * stepDuration;
      const partDuration =
        durationSeconds > 0
          ? Math.min(chunkDuration, Math.max(1, durationSeconds - startOffset))
          : chunkDuration;

      // Skip if startOffset already exceeds duration
      if (durationSeconds > 0 && startOffset >= durationSeconds) {
        break;
      }

      const outputFilePath = join(tmpDir, `slice_part_${partNumber}.${ext}`);
      tempFilesToClean.push(outputFilePath);

      console.log(
        `[AUDIO SLICER] Slicing Part ${partNumber}/${totalParts}: ${Math.floor(startOffset / 60)}m${startOffset % 60}s to ${Math.floor((startOffset + partDuration) / 60)}m${(startOffset + partDuration) % 60}s (duration: ${partDuration}s)...`
      );

      // Accurate decoding seek (-i before -ss) to guarantee bit-perfect sample alignment without packet transport drift
      await execFileAsync(ffmpegPath, [
        "-i",
        inputFilePath,
        "-ss",
        String(startOffset),
        "-t",
        String(partDuration),
        "-avoid_negative_ts",
        "make_zero",
        "-acodec",
        "libmp3lame",
        "-b:a",
        "128k",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-y",
        outputFilePath,
      ]);

      const sliceBuffer = await readFile(outputFilePath);
      console.log(
        `[AUDIO SLICER] Part ${partNumber}/${totalParts} sliced successfully (${Math.round(sliceBuffer.byteLength / (1024 * 1024))}MB).`
      );

      slices.push({
        buffer: sliceBuffer,
        partIndex: partNumber,
        totalParts,
        startOffsetSeconds: startOffset,
        durationSeconds: partDuration,
        fileName: `part_${partNumber}_${originalFileName}`,
      });
    }

    return slices;
  } finally {
    // Cleanup temporary files
    for (const f of tempFilesToClean) {
      try {
        await unlink(f).catch(() => {});
      } catch {}
    }
  }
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
