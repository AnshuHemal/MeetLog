const ADDRESS = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:".]{2,}$/;

export const isEmailAddress = (text: string) => text.length <= 254 && ADDRESS.test(text);

/** Reads what people paste from other programs, such as "Asha Rao <asha@example.com>; ben@example.com". */
export function readAddresses(text: string): { emails: string[]; unreadable: string[] } {
  const parts = text.split(/[,;\n]+/).flatMap((part) => part.match(/<([^<>]+)>/)?.[1] ?? part.trim().split(/\s+/));
  const addresses = [...new Set(parts.map((part) => part.trim().toLowerCase()).filter(Boolean))];
  return { emails: addresses.filter(isEmailAddress), unreadable: addresses.filter((address) => !isEmailAddress(address)) };
}
