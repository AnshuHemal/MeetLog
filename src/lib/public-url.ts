const PRIVATE_HOSTS = [
  /^localhost$/,
  /\.(localhost|local|internal)$/,
  /^0\./,
  /^10\./,
  /^127\./,
  /^169\.254\./, // Cloud metadata services
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^\[/, // IPv6 literals: media links use host names, and private ranges are easy to miss here
];

/**
 * Parses a link a user asked the server to open. Returns null unless it is an http(s)
 * address on a public host, so the server cannot be pointed at its own network.
 */
export function parsePublicUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const isWeb = url.protocol === "http:" || url.protocol === "https:";
  return isWeb && !PRIVATE_HOSTS.some((host) => host.test(url.hostname)) ? url : null;
}
