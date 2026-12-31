/* global CONFIG */

/**
 * MeetLog's service worker. src/app/sw.js/route.ts serves it with CONFIG added at the top.
 *
 * It keeps only the app's own files and the offline page on the device. Meetings, transcripts
 * and API answers always come from the network, so nothing private is left behind after signing
 * out and permission changes apply at once.
 */

const SHELL_CACHE = `meetlog-shell-${CONFIG.version}`;
const STATIC_CACHE = `meetlog-static-${CONFIG.version}`;

self.addEventListener("install", (event) => {
  event.waitUntil(storeOfflinePage());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      removeOldCaches(),
      self.registration.navigationPreload?.enable(),
      self.clients.claim(),
    ]),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("push", (event) => {
  // Phones withdraw the permission from apps that receive a message and show nothing.
  const message = event.data?.json() ?? {};
  event.waitUntil(
    self.registration.showNotification(message.title ?? "MeetLog", {
      body: message.body,
      tag: message.tag,
      data: { url: message.url },
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openFromNotification(event.notification.data?.url));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method === "POST" && url.pathname === CONFIG.share.url) {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== "GET") return;

  if (request.mode === "navigate") {
    event.respondWith(loadPage(event));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(fromCacheFirst(request, STATIC_CACHE));
  } else if (CONFIG.shellAssets.includes(url.pathname)) {
    event.respondWith(fromCacheFirst(request, SHELL_CACHE));
  }
  // Everything else, including API calls and audio, goes to the network untouched.
});

/** Stores the offline page together with the styles, fonts and scripts it links to. */
async function storeOfflinePage() {
  const page = await fetch(CONFIG.offlineUrl, { cache: "reload", credentials: "omit" });
  if (!page.ok) throw new Error(`Offline page answered ${page.status}`);

  const html = await page.clone().text();
  const linkedFiles = new Set(html.match(/\/_next\/static\/[^"'\\\s<>()&]+/g) ?? []);

  const cache = await caches.open(SHELL_CACHE);
  await cache.addAll([...linkedFiles, ...CONFIG.shellAssets]);
  await cache.put(CONFIG.offlineUrl, page);
}

async function removeOldCaches() {
  const current = [SHELL_CACHE, STATIC_CACHE, CONFIG.share.cache];
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith("meetlog-") && !current.includes(name)).map((name) => caches.delete(name)));
}

async function loadPage(event) {
  try {
    return (await event.preloadResponse) ?? (await fetch(event.request));
  } catch {
    return (await caches.match(CONFIG.offlineUrl)) ?? Response.error();
  }
}

/** Uses the window that is already open, so a recording in progress there is not thrown away. */
async function openFromNotification(path = CONFIG.launchUrl) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const openWindow = windows.find((client) => client.focused) ?? windows[0];
  if (!openWindow) return self.clients.openWindow(path);

  await openWindow.focus().catch(() => {});
  openWindow.postMessage({ type: CONFIG.openPathMessage, path });
}

/** Safe for files whose name changes whenever their content does. */
async function fromCacheFirst(request, cacheName) {
  const stored = await caches.match(request, { ignoreVary: true });
  if (stored) return stored;

  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone()).catch(() => {}); // A full disk must not break the page
  }
  return response;
}

/** Holds a recording or link shared from another app until the upload screen collects it. */
async function receiveShare(request) {
  const { cache: cacheName, fields, fileKey, detailsKey } = CONFIG.share;
  const continueTo = (path) => Response.redirect(new URL(path, self.location.origin), 303);

  try {
    const form = await request.formData();
    const recording = form.get(fields.recording);
    const hasRecording = recording instanceof File && recording.size > 0;
    const details = {
      title: String(form.get(fields.title) ?? ""),
      link: findLink(form.get(fields.link), form.get(fields.text)),
      fileName: hasRecording ? recording.name : null,
      receivedAt: Date.now(),
    };

    await caches.delete(cacheName);
    const cache = await caches.open(cacheName);
    if (hasRecording) {
      await cache.put(fileKey, new Response(recording, { headers: { "Content-Type": recording.type || "application/octet-stream" } }));
    }
    await cache.put(detailsKey, Response.json(details));
    return continueTo(CONFIG.share.nextUrl);
  } catch {
    return continueTo(CONFIG.share.failedUrl);
  }
}

/** Android apps often put the link inside the shared text instead of its own field. */
function findLink(...values) {
  for (const value of values) {
    const match = String(value ?? "").match(/https?:\/\/\S+/);
    if (match) return match[0];
  }
  return null;
}
