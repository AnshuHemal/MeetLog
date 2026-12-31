import { createECDH } from "crypto";
import fs from "fs";
import path from "path";

/**
 * Adds the secret key for phone notifications to .env. Copy the same value to the hosting
 * settings. An existing key is kept: a new one would silence every device that is signed up.
 */

const envPath = path.resolve(process.cwd(), ".env");
const env = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";

if (/^VAPID_PRIVATE_KEY=\S+/m.test(env)) {
  console.log("VAPID_PRIVATE_KEY is already in .env. Nothing was changed.");
} else {
  const pair = createECDH("prime256v1");
  pair.generateKeys();
  const bytes = pair.getPrivateKey();
  const privateKey = Buffer.concat([Buffer.alloc(32 - bytes.length), bytes]).toString("base64url"); // Always 32 bytes

  const newLine = env.includes("\r\n") ? "\r\n" : "\n";
  const lines = ["", "# Phone notifications (created by: npm run push:key)", `VAPID_PRIVATE_KEY=${privateKey}`, ""];
  fs.writeFileSync(envPath, env.replace(/\s*$/, newLine) + lines.join(newLine));
  console.log("Added VAPID_PRIVATE_KEY to .env. Add the same value to your hosting settings.");
}
