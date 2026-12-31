import { createECDH } from "crypto";

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

/**
 * The key pair that proves to Google, Apple and Mozilla that a notification comes from this
 * installation. Only the private half is configured; the public half is calculated from it.
 * Returns null when notifications are not set up.
 */
export function getVapidKeys(): VapidKeys | null {
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!privateKey) return null;

  try {
    const pair = createECDH("prime256v1");
    pair.setPrivateKey(privateKey, "base64url");
    return { privateKey, publicKey: pair.getPublicKey("base64url") };
  } catch {
    console.warn("[PUSH] VAPID_PRIVATE_KEY is not a valid key. Create one with: npm run push:key");
    return null;
  }
}
