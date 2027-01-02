export const DEFAULT_PATH = "/dashboard";

const APP = "http://app.invalid";

/**
 * Where to go after signing in. The address comes from a link that anybody can write, so only
 * pages of this app count: no other websites, and no "javascript:".
 */
export function readNextPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || !URL.canParse(value, APP)) return DEFAULT_PATH;
  const { origin, pathname, search, hash } = new URL(value, APP);
  // "/..//example.com" becomes "//example.com", which browsers read as another website
  return origin === APP && !pathname.startsWith("//") ? pathname + search + hash : DEFAULT_PATH;
}

/** Keeps the goal on the way through the other sign-in pages. */
export const withNextPath = (page: string, next: string) => (next === DEFAULT_PATH ? page : `${page}?${new URLSearchParams({ next })}`);
