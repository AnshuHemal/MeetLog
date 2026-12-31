import { createHash, randomBytes, randomUUID } from "crypto";
import fs from "fs";
import { AwsClient } from "aws4fetch";

/**
 * Prepares Backblaze B2 for the recordings. Needs B2_KEY_ID and B2_APPLICATION_KEY in .env, creates
 * a private bucket, writes B2_BUCKET and B2_ENDPOINT to .env, and tries everything the app does.
 * Can be run again at any time.
 */

const ENV_FILE = ".env";
const NEEDED = ["listBuckets", "writeBuckets", "listFiles", "readFiles", "writeFiles", "deleteFiles"];
const LIFECYCLE = [{ fileNamePrefix: "", daysFromUploadingToHiding: null, daysFromHidingToDeleting: 1, daysFromStartingToCancelingUnfinishedLargeFiles: 1 }];
// The signed links are the protection, not the website that uses them. So the address of the app may change.
const CORS = `<CORSConfiguration><CORSRule><AllowedOrigin>*</AllowedOrigin><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod><AllowedMethod>PUT</AllowedMethod><AllowedHeader>*</AllowedHeader><ExposeHeader>ETag</ExposeHeader><ExposeHeader>Content-Range</ExposeHeader><ExposeHeader>Content-Length</ExposeHeader><MaxAgeSeconds>86400</MaxAgeSeconds></CORSRule></CORSConfiguration>`;
const ORIGIN = "https://meetlog.example";

class SetupError extends Error {}
const say = (text) => console.log(`✓ ${text}`);

function saveToEnv(name, value) {
  const content = fs.readFileSync(ENV_FILE, "utf8");
  const line = `${name}=${value}`;
  const existing = new RegExp(`^${name}=.*$`, "m");
  const newLine = content.includes("\r\n") ? "\r\n" : "\n";
  fs.writeFileSync(ENV_FILE, existing.test(content) ? content.replace(existing, () => line) : content.replace(/\s*$/, `${newLine}${newLine}`) + line + newLine);
}

async function signIn(keyId, secret) {
  const authorization = `Basic ${Buffer.from(`${keyId}:${secret}`).toString("base64")}`;
  const response = await fetch("https://api.backblazeb2.com/b2api/v3/b2_authorize_account", { headers: { Authorization: authorization } });
  const answer = await response.json();
  if (!response.ok) throw new SetupError("Backblaze does not accept B2_KEY_ID and B2_APPLICATION_KEY. Please copy both again.");

  const { apiUrl, s3ApiUrl, capabilities, bucketId } = answer.apiInfo.storageApi;
  const missing = NEEDED.filter((name) => !capabilities.includes(name));
  if (bucketId || missing.length > 0) {
    throw new SetupError(`This key may not do enough (${missing.join(", ") || "only one bucket"}). Please create a new one for all buckets, with "Read and Write".`);
  }
  const call = async (name, body) => {
    const result = await fetch(`${apiUrl}/b2api/v3/${name}`, {
      method: "POST",
      headers: { Authorization: answer.authorizationToken },
      body: JSON.stringify({ accountId: answer.accountId, ...body }),
    });
    const data = await result.json();
    if (!result.ok) throw new SetupError(`Backblaze refused ${name}: ${data.message}`);
    return data;
  };
  return { call, endpoint: s3ApiUrl };
}

async function prepareBucket(call, wantedName) {
  const settings = { lifecycleRules: LIFECYCLE, defaultServerSideEncryption: { mode: "SSE-B2", algorithm: "AES256" } };
  const existing = wantedName && (await call("b2_list_buckets", { bucketName: wantedName })).buckets[0];
  if (existing) {
    if (existing.bucketType !== "allPrivate") throw new SetupError(`The bucket "${wantedName}" is public. Recordings need a private one.`);
    await call("b2_update_bucket", { bucketId: existing.bucketId, ...settings });
    return wantedName;
  }
  const bucketName = wantedName || `meetlog-recordings-${randomBytes(4).toString("hex")}`;
  await call("b2_create_bucket", { bucketName, bucketType: "allPrivate", ...settings });
  return bucketName;
}

/** Does what a browser and the app do with a recording. */
async function tryIt(client, bucketUrl) {
  const file = `${bucketUrl}/test/${randomUUID()}.txt`;
  const sign = async (method) => (await client.sign(`${file}?X-Amz-Expires=300`, { method, aws: { signQuery: true } })).url;
  const expect = (isRight, step, response) => {
    if (!isRight) throw new SetupError(`The test failed: ${step} (HTTP ${response.status}).`);
  };

  const link = await sign("PUT");
  const question = await fetch(link, { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "PUT" } });
  expect(question.ok && question.headers.has("access-control-allow-origin"), "a browser may not upload", question);
  const upload = await fetch(link, { method: "PUT", headers: { Origin: ORIGIN }, body: "0123456789" });
  expect(upload.ok && /etag/i.test(upload.headers.get("access-control-expose-headers") ?? ""), "uploading", upload);
  const part = await fetch(await sign("GET"), { headers: { Origin: ORIGIN, Range: "bytes=2-4" } });
  expect(part.status === 206 && (await part.text()) === "234" && part.headers.has("access-control-allow-origin"), "playing from the middle", part);
  const stranger = await fetch(file);
  expect(!stranger.ok, "the file is public", stranger);

  const versions = await (await client.fetch(`${bucketUrl}?versions=&prefix=test/`)).text();
  for (const [, key, versionId] of versions.matchAll(/<Key>([^<]+)<\/Key>[\s\S]*?<VersionId>([^<]+)<\/VersionId>/g)) {
    const removed = await client.fetch(`${bucketUrl}/${key}?versionId=${encodeURIComponent(versionId)}`, { method: "DELETE" });
    expect(removed.ok, "deleting", removed);
  }
}

async function main() {
  process.loadEnvFile(ENV_FILE);
  const { B2_KEY_ID: keyId, B2_APPLICATION_KEY: secret, B2_BUCKET: wantedName } = process.env;
  if (!keyId || !secret) throw new SetupError("Please add B2_KEY_ID and B2_APPLICATION_KEY to .env first.");

  const { call, endpoint } = await signIn(keyId.trim(), secret.trim());
  say("The key works");

  const bucketName = await prepareBucket(call, wantedName?.trim());
  saveToEnv("B2_BUCKET", bucketName);
  saveToEnv("B2_ENDPOINT", endpoint);
  say(`The private bucket "${bucketName}" is ready, and B2_BUCKET and B2_ENDPOINT are in .env`);

  const region = new URL(endpoint).host.split(".")[1];
  const client = new AwsClient({ accessKeyId: keyId.trim(), secretAccessKey: secret.trim(), service: "s3", region });
  const bucketUrl = `${endpoint}/${bucketName}`;
  const cors = await client.fetch(`${bucketUrl}?cors=`, {
    method: "PUT",
    headers: { "Content-Type": "application/xml", "Content-MD5": createHash("md5").update(CORS).digest("base64") },
    body: CORS,
  });
  if (!cors.ok) throw new SetupError(`Browsers could not be allowed (HTTP ${cors.status}): ${(await cors.text()).slice(0, 200)}`);

  // New rules can take a moment to arrive everywhere
  for (let tries = 1; ; tries++) {
    try {
      await tryIt(client, bucketUrl);
      break;
    } catch (error) {
      if (tries === 6) throw error;
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
  say("Uploading, playing from the middle and deleting work, and strangers cannot open a file");
  console.log("\nDone. Add these four to your hosting too: B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET, B2_ENDPOINT");
}

main().catch((error) => {
  console.error(`✗ ${error instanceof SetupError ? error.message : `It did not work: ${error.message}`}`);
  process.exitCode = 1;
});
