import { NextRequest, NextResponse } from "next/server";
import { authorizeWorkspace } from "@/lib/access";
import { createStorageKey } from "@/lib/recording-files";
import { checkNewRecording } from "@/lib/recording-access";
import { cancelUpload, finishUpload, isAllowedSize, startUpload } from "@/lib/recording-storage";
import { getStorageKey, toRecordingAddress } from "@/lib/recording-url";

export const maxDuration = 300;

const NO_STORAGE_ERROR = "Recordings cannot be saved right now. Please try again later.";
const MEDIA_TYPE = /^(audio|video)\/[\w.+-]+$/;
const TAG = /^[\w-]{1,128}$/;

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Someone who may add recordings to the workspace, and what they sent. */
async function readRequest(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const access = await authorizeWorkspace(body?.workspaceSlug, "MEMBER");
  return { body, access };
}

/** An upload that was started for this workspace. */
function readUpload(body: { address?: unknown; uploadId?: unknown }, workspaceId: string) {
  const address = String(body.address ?? "");
  const uploadId = String(body.uploadId ?? "");
  const key = getStorageKey(address);
  return key && uploadId && checkNewRecording(address, workspaceId) === null ? { key, uploadId } : null;
}

function reportProblem(error: unknown) {
  console.error("[STORAGE]", error instanceof Error ? error.message : error); // Only concerns whoever runs the app
  return refuse(NO_STORAGE_ERROR, 503);
}

/** Starts an upload. The browser then sends the parts directly to the storage. */
export async function POST(request: NextRequest) {
  const { body, access } = await readRequest(request);
  if (!access.success) return refuse(access.error, 403);
  if (!isAllowedSize(body.size)) return refuse("Recordings can have up to 2 GB.", 400);

  try {
    const key = createStorageKey(access.workspaceId, String(body.fileName ?? ""));
    const contentType = MEDIA_TYPE.test(body.contentType) ? body.contentType : "audio/mpeg";
    return NextResponse.json({ address: toRecordingAddress(key), ...(await startUpload(key, body.size, contentType)) });
  } catch (error) {
    return reportProblem(error);
  }
}

/** Puts the parts together. */
export async function PUT(request: NextRequest) {
  const { body, access } = await readRequest(request);
  if (!access.success) return refuse(access.error, 403);

  const upload = readUpload(body, access.workspaceId);
  const tags: unknown = body.tags;
  if (!upload || !Array.isArray(tags) || tags.length === 0 || !tags.every((tag) => typeof tag === "string" && TAG.test(tag))) {
    return refuse("This upload is not complete.", 400);
  }

  try {
    await finishUpload(upload.key, upload.uploadId, tags);
    return NextResponse.json({ success: true });
  } catch (error) {
    return reportProblem(error);
  }
}

/** Throws away the parts of an upload that failed. */
export async function DELETE(request: NextRequest) {
  const { body, access } = await readRequest(request);
  if (!access.success) return refuse(access.error, 403);

  const upload = readUpload(body, access.workspaceId);
  if (upload) await cancelUpload(upload.key, upload.uploadId).catch(() => {}); // The storage does it by itself after a day
  return NextResponse.json({ success: true });
}
