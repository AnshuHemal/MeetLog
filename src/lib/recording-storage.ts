import { AwsClient } from "aws4fetch";

/**
 * The private bucket at Backblaze B2 that keeps the recordings. Browsers upload and play directly
 * there, with links that are signed here and expire. It speaks the S3 protocol, so another
 * service with that protocol only needs other values in the environment.
 */

const PART_SIZE = 8 * 1024 * 1024; // At least 5 MB, except for the last part
const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024;
const UPLOAD_LINK_SECONDS = 6 * 60 * 60;
/** Links to play stay the same for this long, so that a player can go on with what it has loaded. */
const PLAY_WINDOW_SECONDS = 6 * 60 * 60;
const REQUEST_TIMEOUT_MS = 30_000;
const TRANSFER_TIMEOUT_MS = 280_000;
const CONNECTION_TRIES = 3;

export class StorageError extends Error {}

/** The file does not exist, or not any more. */
export class RecordingMissingError extends StorageError {}

function getBucket() {
  const { B2_ENDPOINT, B2_BUCKET, B2_KEY_ID, B2_APPLICATION_KEY } = process.env;
  if (!B2_ENDPOINT || !B2_BUCKET || !B2_KEY_ID || !B2_APPLICATION_KEY) {
    throw new StorageError("B2_ENDPOINT, B2_BUCKET, B2_KEY_ID or B2_APPLICATION_KEY is not set. Create them with: npm run storage:setup");
  }
  const host = B2_ENDPOINT.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return {
    url: `https://${host}/${B2_BUCKET.trim()}`,
    client: new AwsClient({
      accessKeyId: B2_KEY_ID.trim(),
      secretAccessKey: B2_APPLICATION_KEY.trim(),
      service: "s3",
      region: host.split(".")[1], // s3.us-west-004.backblazeb2.com
      retries: 2,
    }),
  };
}

const getFileUrl = (bucketUrl: string, key: string) => new URL(`${bucketUrl}/${key.split("/").map(encodeURIComponent).join("/")}`);

/** Tries again when the connection breaks, which fetch reports as a TypeError. Answers with an error are retried by the client. */
async function withConnectionRetries<T>(work: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof TypeError) || tries === CONNECTION_TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * tries));
    }
  }
}

async function request(key: string, query: Record<string, string>, init: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  const { url, client } = getBucket();
  const address = key ? getFileUrl(url, key) : new URL(url);
  for (const [name, value] of Object.entries(query)) address.searchParams.set(name, value);

  const response = await withConnectionRetries(() => client.fetch(address.href, { ...init, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) }));
  if (response.ok) return response;

  const answer = (await response.text().catch(() => "")).slice(0, 300);
  if (response.status === 404) throw new RecordingMissingError(`Not found: ${key}`);
  throw new StorageError(`The storage answered ${response.status}: ${answer}`);
}

async function signLink(key: string, method: "GET" | "PUT", seconds: number, query: Record<string, string> = {}, signedAt = new Date()) {
  const { url, client } = getBucket();
  const address = getFileUrl(url, key);
  for (const [name, value] of Object.entries({ ...query, "X-Amz-Expires": String(seconds) })) address.searchParams.set(name, value);
  const datetime = signedAt.toISOString().replace(/[-:]|\.\d{3}/g, "");
  return (await client.sign(address.href, { method, aws: { signQuery: true, datetime } })).url;
}

const readTag = (xml: string, tag: string) => xml.match(new RegExp(`<${tag}>([^<]+)</${tag}>`))?.[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&");

export interface UploadPlan {
  uploadId: string;
  partSize: number;
  /** One link for each part of the file, in order. */
  links: string[];
}

export const isAllowedSize = (size: number) => Number.isSafeInteger(size) && size > 0 && size <= MAX_FILE_SIZE;

/** Prepares an upload in parts, so that a bad connection only repeats a small piece. */
export async function startUpload(key: string, size: number, contentType: string): Promise<UploadPlan> {
  const response = await request(key, { uploads: "" }, { method: "POST", headers: { "Content-Type": contentType } });
  const uploadId = readTag(await response.text(), "UploadId");
  if (!uploadId) throw new StorageError("The storage did not start the upload.");

  const parts = Array.from({ length: Math.ceil(size / PART_SIZE) }, (_, index) => String(index + 1));
  const links = await Promise.all(parts.map((partNumber) => signLink(key, "PUT", UPLOAD_LINK_SECONDS, { partNumber, uploadId })));
  return { uploadId, partSize: PART_SIZE, links };
}

/** Puts the parts together. The tags are what the storage answered to each part. */
export async function finishUpload(key: string, uploadId: string, tags: string[]): Promise<void> {
  const parts = tags.map((tag, index) => `<Part><PartNumber>${index + 1}</PartNumber><ETag>"${tag}"</ETag></Part>`).join("");
  const response = await request(
    key,
    { uploadId },
    { method: "POST", headers: { "Content-Type": "application/xml" }, body: `<CompleteMultipartUpload>${parts}</CompleteMultipartUpload>` },
    TRANSFER_TIMEOUT_MS,
  );
  const answer = await response.text(); // Problems can also come with status 200
  if (answer.includes("<Error>")) throw new StorageError(`The upload could not be finished: ${answer.slice(0, 300)}`);
}

export async function cancelUpload(key: string, uploadId: string): Promise<void> {
  await request(key, { uploadId }, { method: "DELETE" });
}

export async function saveFile(key: string, content: Buffer, contentType: string): Promise<void> {
  await request(key, {}, { method: "PUT", headers: { "Content-Type": contentType }, body: new Uint8Array(content) }, TRANSFER_TIMEOUT_MS);
}

export async function readFile(key: string): Promise<Buffer> {
  return withConnectionRetries(async () => {
    const response = await request(key, {}, { method: "GET" }, TRANSFER_TIMEOUT_MS);
    return Buffer.from(await response.arrayBuffer());
  });
}

/** Deletes a file for good. Without the versions, B2 would only hide it. Fine with files that are gone already. */
export async function deleteFile(key: string): Promise<void> {
  const xml = await (await request("", { versions: "", prefix: key }, { method: "GET" })).text();
  const versions = [...xml.matchAll(/<(Version|DeleteMarker)>([\s\S]*?)<\/\1>/g)]
    .map(([, , entry]) => ({ key: readTag(entry, "Key"), versionId: readTag(entry, "VersionId") }))
    .filter((version) => version.key === key && version.versionId);

  for (const { versionId } of versions) {
    await request(key, { versionId: versionId! }, { method: "DELETE" }).catch((error) => {
      if (!(error instanceof RecordingMissingError)) throw error;
    });
  }
}

/** A link that plays the file. Works for 6 to 12 hours, for everybody who has it. */
export function getPlayLink(key: string): Promise<string> {
  const windowMs = PLAY_WINDOW_SECONDS * 1000;
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  return signLink(key, "GET", PLAY_WINDOW_SECONDS * 2, {}, windowStart);
}
