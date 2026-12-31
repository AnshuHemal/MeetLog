import axios from "axios";
import crypto from "crypto";

function cleanEnv(val?: string): string {
  if (!val) return "";
  return val.trim().replace(/^["']|["']$/g, "");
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

