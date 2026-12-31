import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";

/**
 * Webhook addresses and API keys of a workspace's integrations are encrypted before they reach
 * the database (AES-256-GCM). The key is derived from BETTER_AUTH_SECRET, so there is nothing
 * extra to set up; changing that secret means the integrations have to be connected again.
 */

const VERSION = "v1";

interface IntegrationRef {
  workspaceId: string;
  type: string;
}

function getKey(): Buffer {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set.");
  return Buffer.from(hkdfSync("sha256", secret, "", "meetlog/integration-credentials", 32));
}

/** Ties a value to its row, so one workspace's credential is useless when copied to another. */
const getContext = ({ workspaceId, type }: IntegrationRef) => Buffer.from(`${workspaceId}:${type}`);

export function encryptCredential(value: string, integration: IntegrationRef): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv).setAAD(getContext(integration));
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [VERSION, ...[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url"))].join(".");
}

/** Null when nothing is stored, or when it cannot be read and has to be entered again. */
export function decryptCredential(stored: string | null, integration: IntegrationRef): string | null {
  if (!stored) return null;

  try {
    const [version, iv, tag, encrypted] = stored.split(".");
    if (version !== VERSION) return null;
    const decipher = createDecipheriv("aes-256-gcm", getKey(), Buffer.from(iv, "base64url"), { authTagLength: 16 })
      .setAAD(getContext(integration))
      .setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(encrypted, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    console.warn(`[INTEGRATIONS] The saved ${integration.type} credential cannot be read. It has to be connected again.`);
    return null;
  }
}
