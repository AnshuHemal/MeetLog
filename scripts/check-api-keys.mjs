/**
 * Asks Google whether it accepts the Gemini API keys in .env, and prints one line for each.
 * The keys themselves are never shown. The names are the same that src/lib/api-keys.ts reads.
 */

process.loadEnvFile(".env");

const MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1";
const RESULTS = { 200: "works", 429: "works, but has reached its limit for now" };

function findKeys() {
  const names = Object.keys(process.env).filter((name) => /^GEMINI_API_KEYS?(_\d+)?$/.test(name));
  return names.flatMap((name) => {
    const keys = process.env[name].split(/[\s,;"']+/).filter(Boolean);
    return keys.map((key, index) => ({ key, name: keys.length > 1 ? `${name} (${index + 1})` : name }));
  });
}

async function checkKey({ name, key }) {
  try {
    const { status } = await fetch(MODELS_URL, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(15_000) });
    return { isUsable: status in RESULTS, line: `${name} ${RESULTS[status] ?? `was rejected (HTTP ${status})`}` };
  } catch {
    return { isUsable: false, line: `${name} could not be checked. Is there an internet connection?` };
  }
}

const results = await Promise.all(findKeys().map(checkKey));
console.log(`\n${results.filter(({ isUsable }) => isUsable).length} of ${results.length} keys can be used`);
for (const { isUsable, line } of results) console.log(`  ${isUsable ? "✓" : "✗"} ${line}`);
