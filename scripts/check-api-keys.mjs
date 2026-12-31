/**
 * Asks Google and Sarvam whether they accept the API keys in .env, and prints one line for each.
 * The keys themselves are never shown. The names are the same that src/lib/api-keys.ts reads.
 */

process.loadEnvFile(".env");

const PROVIDERS = {
  GEMINI: (key) => ["https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": key } }],
  SARVAM: (key) => [
    "https://api.sarvam.ai/translate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-subscription-key": key },
      body: JSON.stringify({ input: "hi", source_language_code: "en-IN", target_language_code: "hi-IN" }),
    },
  ],
};
const RESULTS = { 200: "works", 402: "has no credits left", 429: "works, but has reached its limit for now" };

function findKeys(provider) {
  const names = Object.keys(process.env).filter((name) => new RegExp(`^${provider}_API_KEYS?(_\\d+)?$`).test(name));
  return names.flatMap((name) => {
    const keys = process.env[name].split(/[\s,;"']+/).filter(Boolean);
    return keys.map((key, index) => ({ key, name: keys.length > 1 ? `${name} (${index + 1})` : name }));
  });
}

async function checkKey(provider, { name, key }) {
  try {
    const [url, options] = PROVIDERS[provider](key);
    const { status } = await fetch(url, { ...options, signal: AbortSignal.timeout(15_000) });
    return { isUsable: status === 200 || status === 429, line: `${name} ${RESULTS[status] ?? `was rejected (HTTP ${status})`}` };
  } catch {
    return { isUsable: false, line: `${name} could not be checked. Is there an internet connection?` };
  }
}

for (const provider of Object.keys(PROVIDERS)) {
  const results = await Promise.all(findKeys(provider).map((entry) => checkKey(provider, entry)));
  console.log(`\n${provider}: ${results.filter(({ isUsable }) => isUsable).length} of ${results.length} keys can be used`);
  for (const { isUsable, line } of results) console.log(`  ${isUsable ? "✓" : "✗"} ${line}`);
}
