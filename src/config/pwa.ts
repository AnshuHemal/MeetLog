import appleSplashScreens from "./apple-splash-screens.json";

export { appleSplashScreens };

/** Colors the phone uses around the app. Page colors match --background in globals.css. */
export const PWA_COLORS = {
  /** Behind the icon while the app starts. Also used by scripts/generate-pwa-assets.mjs. */
  splash: "#0b1120",
  light: "#ffffff",
  dark: "#171717",
} as const;

/** Registered by useServiceWorker and served by src/app/sw.js/route.ts. */
export const SERVICE_WORKER_URL = "/sw.js";
export const OFFLINE_URL = "/offline";

/** Opens the workspace used last. The home screen icon and its shortcuts start here. */
export const LAUNCH_URL = "/launch";

/** Remembers which workspace to open on launch. Holds the workspace slug only. */
export const LAST_WORKSPACE_COOKIE = "meetlog_last_workspace";

/** Where phones send a recording or link shared with MeetLog. Answered by the service worker. */
export const SHARE_TARGET_URL = "/share-target";
export const SHARE_FIELDS = { title: "title", text: "text", link: "url", recording: "recording" } as const;

/** A shared recording waits in this cache until the upload screen picks it up. */
export const SHARE_CACHE = "meetlog-shared-recording";
export const SHARE_FILE_KEY = "/shared-recording/file";
export const SHARE_DETAILS_KEY = "/shared-recording/details";
export const SHARE_MAX_AGE_MS = 60 * 60 * 1000;

/** Sent when the browser is ready to install the app. */
export const INSTALL_EVENT_READY = "meetlog:install-ready";
export const INSTALL_SUGGESTED_KEY = "meetlog-install-suggested-at";
export const INSTALL_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
export const INSTALL_PROMPT_DELAY_MS = 4000;

/** The service worker asks an open window to show a page when a notification is tapped. */
export const OPEN_PATH_MESSAGE = "OPEN_PATH";
/** Who turned notifications on for this device, and when the server last heard from it. */
export const PUSH_DEVICE_KEY = "meetlog-push-device";
export const PUSH_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** An app left open looks for a new version this often, and when it is reopened. */
export const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;
/** Refresh the screen when the app is reopened after at least this long. */
export const RESUME_REFRESH_AFTER_MS = 60 * 1000;
