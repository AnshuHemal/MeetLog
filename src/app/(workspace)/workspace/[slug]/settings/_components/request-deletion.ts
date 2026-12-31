/** Returns what went wrong, or null when it is deleted. Can take a minute with many recordings. */
export async function requestDeletion(url: string, proof: Record<string, string>): Promise<string | null> {
  const response = await fetch(url, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(proof),
  }).catch(() => null);
  if (response?.ok) return null;

  const answer = await response?.json().catch(() => null);
  return answer?.error ?? "Deleting was interrupted. Please check your connection and try again.";
}
