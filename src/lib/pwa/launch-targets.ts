import { LAUNCH_URL } from "@/config/pwa";

/** Screens the home screen icon can open directly, inside whichever workspace was used last. */
const LAUNCH_TARGETS = {
  record: "/upload?tab=studio",
  upload: "/upload",
  import: "/upload?from=share",
  meetings: "/meetings",
  ask: "/ai-chat",
} as const;

export type LaunchTarget = keyof typeof LAUNCH_TARGETS;

export function launchUrl(target: LaunchTarget): string {
  return `${LAUNCH_URL}?to=${target}`;
}

/** Path inside a workspace, or null when the target is missing or unknown. */
export function resolveLaunchTarget(target: string | null): string | null {
  return target && Object.hasOwn(LAUNCH_TARGETS, target) ? LAUNCH_TARGETS[target as LaunchTarget] : null;
}
