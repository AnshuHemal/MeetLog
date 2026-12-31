const PAGE_CHANGE_EVENT = "meetlog:page-change";

/** Called when the app starts to open another page, before that page has arrived. */
export function announcePageChange(url: string): void {
  window.dispatchEvent(new CustomEvent(PAGE_CHANGE_EVENT, { detail: url }));
}

/** Returns a function to stop listening. */
export function onPageChange(callback: (url: string) => void): () => void {
  const handle = (event: Event) => callback((event as CustomEvent<string>).detail);
  window.addEventListener(PAGE_CHANGE_EVENT, handle);
  return () => window.removeEventListener(PAGE_CHANGE_EVENT, handle);
}
