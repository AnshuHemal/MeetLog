import { readFile } from "fs/promises";
import path from "path";
import {
  LAUNCH_URL,
  OFFLINE_URL,
  OPEN_PATH_MESSAGE,
  SHARE_CACHE,
  SHARE_DETAILS_KEY,
  SHARE_FIELDS,
  SHARE_FILE_KEY,
  SHARE_TARGET_URL,
} from "@/config/pwa";
import { launchUrl } from "@/lib/pwa/launch-targets";

// Built once per deployment, so every release has its own version and phones notice the update.
export const dynamic = "force-static";

export async function GET() {
  const config = {
    version: Date.now().toString(36),
    offlineUrl: OFFLINE_URL,
    launchUrl: LAUNCH_URL,
    openPathMessage: OPEN_PATH_MESSAGE,
    shellAssets: ["/logo.svg", "/icons/icon-192.png"],
    share: {
      url: SHARE_TARGET_URL,
      nextUrl: launchUrl("import"),
      failedUrl: `${launchUrl("import")}&problem=share`,
      cache: SHARE_CACHE,
      fields: SHARE_FIELDS,
      fileKey: SHARE_FILE_KEY,
      detailsKey: SHARE_DETAILS_KEY,
    },
  };
  const source = await readFile(path.join(process.cwd(), "src/lib/pwa/service-worker.js"), "utf8");

  return new Response(`const CONFIG = ${JSON.stringify(config)};\n${source}`, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
