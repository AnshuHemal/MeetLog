import axios from "axios";
import crypto from "crypto";

function cleanEnv(val?: string): string {
  if (!val) return "";
  return val.trim().replace(/^["']|["']$/g, "");
}

function extractFolderId(val?: string): string {
  const cleaned = cleanEnv(val);
  if (!cleaned) return "";
  const match = cleaned.match(/folders\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : cleaned;
}

export interface ResumableSessionResult {
  uploadUrl: string;
  fileId?: string;
  isDriveConfigured: boolean;
  error?: string;
}

export interface DriveTokenResult {
  accessToken: string | null;
  error?: string;
}

// In-memory token cache to prevent spamming Google OAuth endpoint
let cachedAccessToken: string | null = null;
let tokenExpiresAt: number = 0;

/**
 * Generates an access token using a Google Cloud Service Account (Zero OAuth, Zero Expiry)
 */
async function getServiceAccountAccessToken(): Promise<string | null> {
  const clientEmail = cleanEnv(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);
  const privateKeyRaw = cleanEnv(process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY);

  if (!clientEmail || !privateKeyRaw) {
    return null;
  }

  try {
    const now = Math.floor(Date.now() / 1000);
    const header = { alg: "RS256", typ: "JWT" };
    const claimSet = {
      iss: clientEmail,
      scope: "https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/drive.file",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    };

    const encodeBase64Url = (obj: any) =>
      Buffer.from(JSON.stringify(obj))
        .toString("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");

    const unsignedToken = `${encodeBase64Url(header)}.${encodeBase64Url(claimSet)}`;

    const sign = crypto.createSign("RSA-SHA256");
    sign.update(unsignedToken);
    sign.end();

    const formattedKey = privateKeyRaw.replace(/\\n/g, "\n");
    const signature = sign
      .sign(formattedKey, "base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");

    const jwt = `${unsignedToken}.${signature}`;

    const res = await axios.post(
      "https://oauth2.googleapis.com/token",
      new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      }),
      {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        timeout: 10000,
      }
    );

    const accessToken = res.data?.access_token || null;
    if (accessToken) {
      cachedAccessToken = accessToken;
      tokenExpiresAt = Date.now() + 3500 * 1000;
      return accessToken;
    }
  } catch (err: any) {
    console.error("[GDRIVE SERVICE ACCOUNT ERROR]", err.response?.data || err.message);
  }

  return null;
}

/**
 * Automatically resolves and fetches a valid Google Drive Access Token
 * Checks cache -> Service Account -> OAuth Refresh Token
 */
export async function getGoogleDriveAccessTokenDetails(): Promise<DriveTokenResult> {
  // 1. Check in-memory cache
  if (cachedAccessToken && Date.now() < tokenExpiresAt - 60000) {
    return { accessToken: cachedAccessToken };
  }

  // 2. Check Service Account credentials first (Zero OAuth, Zero Expiry)
  const serviceAccountToken = await getServiceAccountAccessToken();
  if (serviceAccountToken) {
    return { accessToken: serviceAccountToken };
  }

  const clientId = cleanEnv(process.env.GOOGLE_CLIENT_ID);
  const clientSecret = cleanEnv(process.env.GOOGLE_CLIENT_SECRET);
  const refreshToken = cleanEnv(process.env.GOOGLE_REFRESH_TOKEN);

  if (!clientId || !clientSecret) {
    return {
      accessToken: null,
      error: "GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is not set in the environment.",
    };
  }

  if (!refreshToken) {
    return {
      accessToken: null,
      error: "GOOGLE_REFRESH_TOKEN is not set in the environment. Create it with: npm run gdrive:token",
    };
  }

  // 3. Exchange refresh token with Google
  try {
    const response = await axios.post(
      "https://oauth2.googleapis.com/token",
      new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
      {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        timeout: 15000,
      }
    );

    const newAccessToken = response.data?.access_token || null;
    const expiresIn = response.data?.expires_in || 3600;

    if (newAccessToken) {
      cachedAccessToken = newAccessToken;
      tokenExpiresAt = Date.now() + (expiresIn * 1000);

      return { accessToken: newAccessToken };
    }

    return {
      accessToken: null,
      error: "Failed to obtain access token from Google.",
    };
  } catch (error: any) {
    const errData = error?.response?.data;
    const errCode = errData?.error || error.message;
    const errDesc = errData?.error_description ? ` (${errData.error_description})` : "";
    const isInvalidGrant = errCode === "invalid_grant" || String(errDesc).toLowerCase().includes("expired") || String(errDesc).toLowerCase().includes("revoked");

    console.error(`[GDRIVE] Failed to fetch OAuth access token: ${errCode}${errDesc}`);

    return {
      accessToken: null,
      error: isInvalidGrant
        ? "GOOGLE_REFRESH_TOKEN has expired. Set the OAuth consent screen in Google Cloud to 'In production' (while it is in testing, it expires after 7 days), then create a new one with: npm run gdrive:token"
        : `Google Drive OAuth error: ${errCode}${errDesc}`,
    };
  }
}

export async function getGoogleDriveAccessToken(): Promise<string | null> {
  const result = await getGoogleDriveAccessTokenDetails();
  return result.accessToken;
}

export async function createDriveResumableSession(options: {
  fileName: string;
  mimeType: string;
  fileSize: number;
}): Promise<ResumableSessionResult> {
  const tokenResult = await getGoogleDriveAccessTokenDetails();

  if (!tokenResult.accessToken) {
    return {
      uploadUrl: "",
      isDriveConfigured: false,
      error: tokenResult.error || "Could not authenticate with Google Drive storage.",
    };
  }

  const accessToken = tokenResult.accessToken;
  const folderId = extractFolderId(process.env.GOOGLE_DRIVE_FOLDER_ID);

  try {
    const metadata: Record<string, any> = {
      name: options.fileName,
      mimeType: options.mimeType,
    };

    if (folderId) {
      metadata.parents = [folderId];
    }

    const response = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": options.mimeType,
          "X-Upload-Content-Length": String(options.fileSize),
        },
        body: JSON.stringify(metadata),
      }
    );

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`Google Drive API returned HTTP ${response.status}: ${errText || response.statusText}`);
    }

    const uploadUrl = response.headers.get("Location");
    if (!uploadUrl) {
      throw new Error("Google Drive did not return a Location header for resumable upload.");
    }

    return {
      uploadUrl,
      isDriveConfigured: true,
    };
  } catch (error: any) {
    console.error("[GDRIVE] Resumable session creation error:", error?.message);
    return {
      uploadUrl: "",
      isDriveConfigured: false,
      error: error?.message || "Failed to initialize Google Drive resumable session.",
    };
  }
}

export function getGoogleDriveFileId(urlOrId: string): string {
  const cleaned = urlOrId.trim();
  if (!cleaned.includes("drive.google.com")) {
    return cleaned;
  }

  try {
    const urlObj = new URL(cleaned);
    const id = urlObj.searchParams.get("id");
    if (id) return id;
  } catch (e) {}

  const dMatch = cleaned.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (dMatch) return dMatch[1];

  const folderMatch = cleaned.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];

  return cleaned;
}

export async function downloadGoogleDriveFile(urlOrId: string): Promise<Buffer> {
  const fileId = getGoogleDriveFileId(urlOrId);
  const accessToken = await getGoogleDriveAccessToken();
  if (!accessToken) {
    throw new Error("Google Drive access token could not be generated.");
  }

  console.log(`[GDRIVE] Downloading file ${fileId} from Google Drive Alt Media endpoint...`);
  const response = await axios.get(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    responseType: "arraybuffer",
  });

  return Buffer.from(response.data);
}

export async function deleteGoogleDriveFile(urlOrId: string): Promise<boolean> {
  const fileId = getGoogleDriveFileId(urlOrId);
  if (!fileId) return false;

  const accessToken = await getGoogleDriveAccessToken();
  if (!accessToken) {
    throw new Error("Google Drive access token could not be generated.");
  }

  console.log(`[GDRIVE] Deleting file ${fileId} from Google Drive...`);
  try {
    await axios.delete(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
      timeout: 15000,
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    return true;
  } catch (error: any) {
    if (error.response?.status === 404) {
      console.warn(`[GDRIVE] File ${fileId} not found on Google Drive (already deleted).`);
      return true;
    }
    console.error(`[GDRIVE] Failed to delete file ${fileId}:`, error.response?.data || error.message);
    throw error;
  }
}

export async function uploadBufferToGoogleDrive(
  buffer: Buffer,
  fileName: string,
  mimeType: string = "audio/mpeg",
  onProgress?: (percent: number) => void
): Promise<{ audioUrl: string; fileId: string }> {
  const accessToken = await getGoogleDriveAccessToken();
  if (!accessToken) {
    throw new Error("Google Drive access token could not be generated.");
  }

  const folderId = extractFolderId(process.env.GOOGLE_DRIVE_FOLDER_ID);
  const metadata: Record<string, any> = {
    name: fileName,
    mimeType,
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const totalSize = buffer.length;

  // For small files (<= 5MB), simple multipart upload is fast and efficient
  if (totalSize <= 5 * 1024 * 1024) {
    const boundary = "-------314159265358979323846";
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const multipartBody = Buffer.concat([
      Buffer.from(
        delimiter +
          "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
          JSON.stringify(metadata) +
          delimiter +
          `Content-Type: ${mimeType}\r\n\r\n`
      ),
      buffer,
      Buffer.from(closeDelimiter),
    ]);

    const response = await axios.post(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",
      multipartBody,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        timeout: 180000,
      }
    );

    const fileId = response.data?.id;
    if (!fileId) {
      throw new Error("Google Drive upload failed to return a valid file ID.");
    }

    onProgress?.(100);
    return {
      fileId,
      audioUrl: `https://drive.google.com/file/d/${fileId}/view`,
    };
  }

  // For larger files (> 5MB), use Google Drive's Resumable Upload protocol.
  // This streams the file in chunks with automatic exponential-backoff retries,
  // preventing request timeouts and network aborts on large media recordings.
  console.log(
    `[GDRIVE] Initiating resumable upload session for ${(totalSize / (1024 * 1024)).toFixed(1)}MB file: ${fileName}`
  );

  const initResponse = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": mimeType,
        "X-Upload-Content-Length": String(totalSize),
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!initResponse.ok) {
    const errText = await initResponse.text().catch(() => "");
    throw new Error(
      `Google Drive resumable upload session creation failed (HTTP ${initResponse.status}): ${errText || initResponse.statusText}`
    );
  }

  const uploadUrl = initResponse.headers.get("Location") || initResponse.headers.get("location");
  if (!uploadUrl) {
    throw new Error("Google Drive did not return a Location URL for resumable upload.");
  }

  // Google Drive requires chunk sizes to be multiples of 256 KB.
  // 4MB (4 * 1024 * 1024 = 4,194,304 bytes = 16 * 256 KB) provides high throughput
  // while ensuring each individual chunk upload completes swiftly and safely.
  const CHUNK_SIZE = 4 * 1024 * 1024;
  let offset = 0;
  let fileId = "";

  while (offset < totalSize) {
    const chunkEnd = Math.min(offset + CHUNK_SIZE, totalSize) - 1;
    const chunkLength = chunkEnd - offset + 1;
    const chunkBuffer = buffer.subarray(offset, chunkEnd + 1);
    const contentRange = `bytes ${offset}-${chunkEnd}/${totalSize}`;

    let chunkUploaded = false;
    let lastChunkError: any = null;

    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const chunkRes = await fetch(uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Range": contentRange,
            "Content-Length": String(chunkLength),
            "Content-Type": mimeType,
          },
          body: new Uint8Array(chunkBuffer),
          signal: AbortSignal.timeout(180000), // 3 min timeout per 4MB chunk
        });

        const status = chunkRes.status;

        if (status === 200 || status === 201) {
          const data = (await chunkRes.json().catch(() => ({}))) as Record<string, any>;
          fileId = data.id || "";
          chunkUploaded = true;
          offset = totalSize;
          onProgress?.(100);
          break;
        }

        if (status === 308) {
          chunkUploaded = true;
          offset = chunkEnd + 1;
          const progressPercent = Math.min(99, Math.round((offset / totalSize) * 100));
          console.log(
            `[GDRIVE UPLOAD] Uploaded ${progressPercent}% (${(offset / (1024 * 1024)).toFixed(1)}MB / ${(totalSize / (1024 * 1024)).toFixed(1)}MB)`
          );
          onProgress?.(progressPercent);
          break;
        }

        const errText = await chunkRes.text().catch(() => "");
        throw new Error(`Google Drive returned unexpected status ${status}: ${errText}`);
      } catch (err: any) {
        lastChunkError = err;
        console.warn(
          `[GDRIVE UPLOAD RETRY] Chunk bytes ${offset}-${chunkEnd} failed on attempt ${attempt}/4: ${err.message}`
        );

        // Check current upload offset from Google Drive via query PUT
        try {
          const checkRes = await fetch(uploadUrl, {
            method: "PUT",
            headers: {
              "Content-Range": `bytes */${totalSize}`,
            },
            signal: AbortSignal.timeout(15000),
          });

          if (checkRes.status === 200 || checkRes.status === 201) {
            const data = (await checkRes.json().catch(() => ({}))) as Record<string, any>;
            fileId = data.id || "";
            chunkUploaded = true;
            offset = totalSize;
            break;
          }

          if (checkRes.status === 308) {
            const range = checkRes.headers.get("Range") || checkRes.headers.get("range");
            if (range) {
              const match = range.match(/bytes=0-(\d+)/);
              if (match) {
                const confirmedEnd = parseInt(match[1], 10);
                offset = confirmedEnd + 1;
                chunkUploaded = true;
                break;
              }
            }
          }
        } catch {}

        if (attempt < 4) {
          await new Promise((r) => setTimeout(r, attempt * 1500));
        }
      }
    }

    if (!chunkUploaded) {
      throw new Error(
        `Google Drive upload failed at byte ${offset}/${totalSize}: ${lastChunkError?.message || "Transfer aborted"}`
      );
    }
  }

  if (!fileId) {
    throw new Error("Google Drive resumable upload completed but no file ID was returned.");
  }

  return {
    fileId,
    audioUrl: `https://drive.google.com/file/d/${fileId}/view`,
  };
}