import axios from "axios";
import { countReadyKeys, getApiKeys, isKeyProblem, rejectKey, requireApiKeys, restKey, takeKey, type ApiKey } from "@/lib/api-keys";
import { sliceAudioBuffer, AudioSlice } from "@/lib/audio-slicer";

const BASE_URL = "https://api.sarvam.ai/speech-to-text/job/v1";

const RATE_LIMIT_REST_SECONDS = 60;

/** The key that started a job, as far as this server knows. */
const jobKeys = new Map<string, ApiKey>();

/**
 * The keys to ask about a job, the most likely one first. Only the key that started a job may
 * read it, and another server may have done that.
 */
function getKeysForJob(jobId: string): ApiKey[] {
  const starter = jobKeys.get(jobId);
  const keys = getApiKeys("SARVAM");
  return starter ? [starter, ...keys.filter(({ value }) => value !== starter.value)] : keys;
}

/** No key could start a job. The message is made for the person who uploads; the reason is in the log. */
export class SarvamUnavailableError extends Error {
  constructor() {
    super("Sarvam AI cannot take recordings right now. Please try again later, or upload the recording with Google Gemini.");
  }
}

export interface SarvamJobDetails {
  job_id: string;
  job_state: "Accepted" | "Pending" | "Running" | "Completed" | "Failed";
  created_at: string;
  updated_at: string;
  total_files?: number;
  successful_files_count?: number;
  failed_files_count?: number;
  error_message?: string;
  exception_name?: string;
  job_details?: Array<{
    inputs: Array<{ file_name: string; file_id: string }>;
    outputs: Array<{ file_name: string; file_id: string }>;
    state: string;
    error_message: string;
    exception_name: string | null;
  }>;
}

export interface SarvamTranscriptSegment {
  speaker_id: string;
  start_time_seconds: string | number;
  end_time_seconds: string | number;
  transcript: string;
}

export interface SarvamTranscriptResult {
  request_id: string;
  transcript: string;
  diarized_transcript: {
    entries: SarvamTranscriptSegment[];
  };
}

export interface MultiPartJobSliceInfo {
  jobId: string;
  startOffsetSeconds: number;
  durationSeconds: number;
  partIndex: number;
  totalParts: number;
}

export interface MultiPartJobPayload {
  isMultiPart: true;
  parts: MultiPartJobSliceInfo[];
}

export function isMultiPartSarvamJob(idOrJson: string): boolean {
  if (!idOrJson || typeof idOrJson !== "string") return false;
  return idOrJson.trim().startsWith('{"isMultiPart":true');
}

export function parseMultiPartSarvamJob(idOrJson: string): MultiPartJobPayload | null {
  try {
    if (isMultiPartSarvamJob(idOrJson)) {
      return JSON.parse(idOrJson) as MultiPartJobPayload;
    }
  } catch {}
  return null;
}

async function uploadAndStartSingleSlice(
  slice: AudioSlice,
  languageCode: string = "en-IN",
  numSpeakers?: number,
  failedKeys: ApiKey[] = []
): Promise<string> {
  const maxAttempts = 8;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const key = takeKey("SARVAM", failedKeys);
    if (!key) break;

    const headers = {
      "api-subscription-key": key.value,
      "Content-Type": "application/json",
    };

    try {
      console.log(`[SARVAM] Starting Part ${slice.partIndex}/${slice.totalParts} with ${key.name}...`);

      const initPayload: any = {
        job_parameters: {
          model: "saaras:v3",
          language_code: "unknown",
          with_diarization: true,
        },
      };

      if (numSpeakers && numSpeakers > 0) {
        initPayload.job_parameters.num_speakers = numSpeakers;
      }

      const initResponse = await axios.post(BASE_URL, initPayload, { headers });
      const jobId = initResponse.data.job_id;
      if (!jobId) throw new Error("Failed to get job_id from Sarvam AI.");

      const fileName = slice.fileName || `part_${slice.partIndex}.mp3`;
      const registerResponse = await axios.post(
        `${BASE_URL}/upload-files`,
        {
          job_id: jobId,
          files: [fileName],
        },
        { headers }
      );

      const presignedUrl = registerResponse.data.upload_urls[fileName]?.file_url;
      if (!presignedUrl) throw new Error(`No presigned upload URL returned for ${fileName}`);

      await axios.put(presignedUrl, slice.buffer, {
        headers: {
          "x-ms-blob-type": "BlockBlob",
          "Content-Type": "audio/mpeg",
        },
      });

      await axios.post(`${BASE_URL}/${jobId}/start`, {}, { headers });
      console.log(`[SARVAM] Part ${slice.partIndex}/${slice.totalParts} job ${jobId} successfully started!`);

      jobKeys.set(jobId, key);
      return jobId;
    } catch (error: any) {
      failedKeys.push(key);
      const status = error.response?.status ?? 0;
      const errorMsg = String(error.response?.data?.error?.message || error.response?.data?.message || error.message);

      if (status === 429) restKey(key, RATE_LIMIT_REST_SECONDS);
      else if (isKeyProblem(status, errorMsg)) rejectKey(key, errorMsg);
      else console.error(`[SARVAM] Part ${slice.partIndex} could not be started with ${key.name} (${status}): ${errorMsg}`);
    }
  }

  throw new SarvamUnavailableError();
}

export async function startSarvamTranscriptionJob(
  audioUrl: string,
  languageCode: string = "en-IN",
  numSpeakers?: number
): Promise<string> {
  requireApiKeys("SARVAM", "Sarvam AI is not set up yet. Please upload the recording with Google Gemini.");
  if (countReadyKeys("SARVAM") === 0) throw new SarvamUnavailableError();

  // Step 1: Download the full audio buffer
  console.log(`[SARVAM TRANSCRIPTION] Downloading audio from ${audioUrl.slice(0, 40)}...`);
  let audioBuffer: Buffer;
  if (audioUrl.includes("drive.google.com")) {
    const { downloadGoogleDriveFile } = await import("./gdrive");
    audioBuffer = await downloadGoogleDriveFile(audioUrl);
  } else {
    const audioRes = await axios.get(audioUrl, { responseType: "arraybuffer" });
    audioBuffer = Buffer.from(audioRes.data);
  }

  // If video container, extract pristine speech audio first
  const { isMediaVideo, extractAudioFromVideo } = await import("./media-extractor");
  if (isMediaVideo(audioUrl, audioBuffer)) {
    console.log(`[SARVAM TRANSCRIPTION] Video detected! Extracting speech audio with FFmpeg...`);
    const extracted = await extractAudioFromVideo(audioBuffer, audioUrl);
    audioBuffer = extracted.audioBuffer;
  }

  // Step 2: Slice audio if longer than 2 hours (7000s threshold)
  const slices = await sliceAudioBuffer(audioBuffer, "meeting.mp3");

  // Single Part (<2 hours)
  if (slices.length === 1) {
    return uploadAndStartSingleSlice(slices[0], languageCode, numSpeakers);
  }

  // Multi-Part (>2 hours)
  console.log(
    `[SARVAM TRANSCRIPTION] Dispatching ${slices.length} parallel chunk jobs for long meeting...`
  );

  const failedKeys: ApiKey[] = [];
  const partResults: MultiPartJobSliceInfo[] = [];

  for (const slice of slices) {
    const jobId = await uploadAndStartSingleSlice(slice, languageCode, numSpeakers, failedKeys);
    partResults.push({
      jobId,
      startOffsetSeconds: slice.startOffsetSeconds,
      durationSeconds: slice.durationSeconds,
      partIndex: slice.partIndex,
      totalParts: slice.totalParts,
    });
  }

  const multiPartPayload: MultiPartJobPayload = {
    isMultiPart: true,
    parts: partResults,
  };

  return JSON.stringify(multiPartPayload);
}

export async function getSarvamJobStatus(jobId: string): Promise<SarvamJobDetails> {
  // Handle Multi-Part (>2 Hours) JSON Jobs
  if (isMultiPartSarvamJob(jobId)) {
    const multiPart = parseMultiPartSarvamJob(jobId);
    if (multiPart && multiPart.parts.length > 0) {
      const partDetailsList: SarvamJobDetails[] = [];
      for (const part of multiPart.parts) {
        const details = await getSarvamJobStatus(part.jobId);
        partDetailsList.push(details);
      }

      // If any sub-part failed
      const failedPart = partDetailsList.find((d) => d.job_state === "Failed");
      if (failedPart) {
        return {
          job_id: jobId,
          job_state: "Failed",
          created_at: partDetailsList[0]?.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
          error_message: failedPart.error_message || "One of the audio parts failed transcription.",
        };
      }

      // If all sub-parts completed
      const allCompleted = partDetailsList.every((d) => d.job_state === "Completed");
      if (allCompleted) {
        const aggregatedJobDetails = partDetailsList.flatMap((d) => d.job_details || []);
        return {
          job_id: jobId,
          job_state: "Completed",
          created_at: partDetailsList[0]?.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
          job_details: aggregatedJobDetails,
        };
      }

      // Otherwise Running / Pending
      const anyRunning = partDetailsList.some((d) => d.job_state === "Running");
      return {
        job_id: jobId,
        job_state: anyRunning ? "Running" : "Pending",
        created_at: partDetailsList[0]?.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }
  }

  for (const key of getKeysForJob(jobId)) {
    try {
      const response = await axios.get(`${BASE_URL}/${jobId}/status`, {
        headers: { "api-subscription-key": key.value },
        timeout: 10000,
      });
      jobKeys.set(jobId, key);
      return response.data;
    } catch (error: any) {
      // Not a problem of the key itself: Sarvam also answers 403 when another key started the job.
      console.warn(`[SARVAM] ${key.name} could not read the status of job ${jobId} (${error.response?.status || error.message}).`);
    }
  }

  throw new Error(`The status of Sarvam job ${jobId} could not be read with any key.`);
}

export async function downloadSarvamJobTranscript(jobId: string, outputFileName: string): Promise<SarvamTranscriptResult> {
  for (const key of getKeysForJob(jobId)) {
    try {
      const response = await axios.post(
        `${BASE_URL}/download-files`,
        { job_id: jobId, files: [outputFileName] },
        { headers: { "api-subscription-key": key.value, "Content-Type": "application/json" }, timeout: 15000 }
      );
      const downloadUrl = response.data.download_urls?.[outputFileName]?.file_url;
      if (!downloadUrl) throw new Error(`No download address for ${outputFileName}`);

      const transcript = await axios.get(downloadUrl, { timeout: 30000 });
      jobKeys.set(jobId, key);
      return transcript.data;
    } catch (error: any) {
      console.warn(`[SARVAM] ${key.name} could not download job ${jobId} (${error.response?.status || error.message}).`);
    }
  }

  throw new Error(`The transcript of Sarvam job ${jobId} could not be downloaded with any key.`);
}
