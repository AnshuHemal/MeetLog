"use client";

const PARTS_AT_ONCE = 3;
const TRIES = 4;
const DURATION_TIMEOUT_MS = 3000;

interface UploadPlan {
  address: string;
  uploadId: string;
  partSize: number;
  links: string[];
}

interface UploadOptions {
  workspaceSlug: string;
  onProgress?: (percent: number) => void;
}

export interface UploadedRecording {
  /** What a meeting saves as its recording. */
  audioUrl: string;
  /** In seconds. Zero when the browser cannot tell. */
  duration: number;
}

/** Sends a recording directly to the storage, in parts. A part that fails is sent again. */
export async function uploadRecording(file: File, { workspaceSlug, onProgress }: UploadOptions): Promise<UploadedRecording> {
  const plan: UploadPlan = await callServer("POST", { workspaceSlug, fileName: file.name, size: file.size, contentType: file.type });
  const upload = { workspaceSlug, address: plan.address, uploadId: plan.uploadId };

  const sentBytes = plan.links.map(() => 0);
  const report = (index: number, bytes: number) => {
    sentBytes[index] = bytes;
    const percent = Math.round((sentBytes.reduce((sum, sent) => sum + sent, 0) / file.size) * 100);
    onProgress?.(Math.min(99, percent)); // 100 means that it is saved
  };

  const stop = new AbortController();
  const tags: string[] = [];
  let nextIndex = 0;
  const sendParts = async () => {
    while (nextIndex < plan.links.length) {
      const index = nextIndex++;
      const part = file.slice(index * plan.partSize, (index + 1) * plan.partSize);
      tags[index] = await sendPart(plan.links[index], part, stop.signal, (bytes) => report(index, bytes));
    }
  };

  try {
    onProgress?.(0);
    await Promise.all(Array.from({ length: PARTS_AT_ONCE }, sendParts));
    await callServer("PUT", { ...upload, tags });
  } catch (error) {
    stop.abort();
    void callServer("DELETE", upload).catch(() => {});
    throw error;
  }
  onProgress?.(100);
  return { audioUrl: plan.address, duration: await readAudioDuration(file) };
}

async function callServer(method: "POST" | "PUT" | "DELETE", body: object) {
  const response = await fetch("/api/recordings/uploads", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer) throw new Error(answer?.error ?? "The upload did not work. Please try again.");
  return answer;
}

/** Returns the tag that the storage gives the part. */
async function sendPart(link: string, part: Blob, signal: AbortSignal, onProgress: (bytes: number) => void): Promise<string> {
  for (let tries = 1; ; tries++) {
    try {
      return await putBlob(link, part, signal, onProgress);
    } catch (error) {
      onProgress(0);
      if (signal.aborted || tries === TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (tries - 1)));
      if (signal.aborted) throw error;
    }
  }
}

/** With XMLHttpRequest, because fetch cannot tell how much was sent. */
function putBlob(link: string, part: Blob, signal: AbortSignal, onProgress: (bytes: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = () => reject(new Error("The upload was interrupted. Please check your connection and try again."));
    request.open("PUT", link);
    request.upload.onprogress = ({ loaded }) => onProgress(loaded);
    request.onerror = request.onabort = fail;
    request.onload = () => {
      const tag = request.getResponseHeader("ETag")?.replaceAll('"', "");
      if (request.status !== 200 || !tag) return fail();
      onProgress(part.size);
      resolve(tag);
    };
    signal.addEventListener("abort", () => request.abort(), { once: true });
    request.send(part);
  });
}

export function readAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    const address = URL.createObjectURL(file);
    const finish = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(address);
      resolve(Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0);
    };
    const timer = setTimeout(finish, DURATION_TIMEOUT_MS);
    audio.preload = "metadata";
    audio.onloadedmetadata = audio.onerror = finish;
    audio.src = address;
  });
}
