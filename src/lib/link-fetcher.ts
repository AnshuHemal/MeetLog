import axios from "axios";
import { extractAudioFromVideo, isMediaVideo } from "./media-extractor";
import { downloadGoogleDriveFile } from "./gdrive";
import { saveRecording } from "./recording-files";

export interface IngestedLinkResult {
  audioUrl: string;
  title: string;
  durationSeconds: number;
}

/**
 * Downloads media from a link to Google Drive or directly to a file,
 * extracts a pristine 16kHz speech MP3, and saves it in our storage.
 */
export async function ingestMediaLink(
  rawUrl: string,
  workspaceId: string,
  preferredTitle?: string,
  onLog?: (category: string, message: string) => void
): Promise<IngestedLinkResult> {
  const url = rawUrl.trim();

  const log = (cat: string, msg: string) => {
    console.log(`[LINK INGESTION] [${cat}] ${msg}`);
    if (onLog) onLog(cat, msg);
  };

  log("validate", "Validating remote media address...");

  const isGoogleDrive = url.includes("drive.google.com");

  let audioBuffer: Buffer;
  let detectedTitle = preferredTitle || "";

  // ─── 1. Google Drive Media Ingestion ──────────────────────────────────────
  if (isGoogleDrive) {
    log("gdrive", "Retrieving Google Drive shared recording...");
    const rawBuffer = await downloadGoogleDriveFile(url);

    if (isMediaVideo(url, rawBuffer)) {
      log("extract", "Extracting 16kHz speech audio from Google Drive video recording...");
      const extracted = await extractAudioFromVideo(rawBuffer, "gdrive_media.mp4");
      audioBuffer = extracted.audioBuffer;
    } else {
      audioBuffer = rawBuffer;
    }

    if (!detectedTitle) {
      detectedTitle = `Google Drive Recording ${new Date().toLocaleDateString()}`;
    }
  }

  // ─── 2. Direct Audio / Video URL Ingestion ────────────────────────────────
  else {
    log("download", `Connecting to direct media stream (${url.slice(0, 45)})...`);

    // If Dropbox link, ensure raw download query
    let downloadUrl = url;
    if (downloadUrl.includes("dropbox.com") && downloadUrl.includes("dl=0")) {
      downloadUrl = downloadUrl.replace("dl=0", "raw=1");
    }

    const res = await axios.get(downloadUrl, {
      responseType: "arraybuffer",
      timeout: 300000, // 5 min timeout
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    });

    const rawBuffer = Buffer.from(res.data);
    log("download", `Downloaded ${(rawBuffer.length / (1024 * 1024)).toFixed(1)}MB media stream.`);

    if (isMediaVideo(url, rawBuffer)) {
      log("extract", "Transcoding video stream into 16kHz speech audio via FFmpeg...");
      const extracted = await extractAudioFromVideo(rawBuffer, url);
      audioBuffer = extracted.audioBuffer;
    } else {
      audioBuffer = rawBuffer;
    }

    if (!detectedTitle) {
      const cleanName = url.split("?")[0].split("/").pop() || "Media Recording";
      detectedTitle = cleanName.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");
    }
  }

  // ─── 3. Save the Extracted Speech MP3 ────────────────────────────────────
  log("storage", `Saving ${(audioBuffer.length / (1024 * 1024)).toFixed(1)}MB speech audio into workspace cloud storage...`);
  const audioUrl = await saveRecording(workspaceId, audioBuffer);

  log("success", "Speech audio stored in cloud storage! Meeting ready for transcription.");

  return {
    audioUrl,
    title: detectedTitle || "Media Recording",
    durationSeconds: 0, // Known after the transcription
  };
}
