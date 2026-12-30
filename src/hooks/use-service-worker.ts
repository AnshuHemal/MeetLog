import { useCallback, useEffect, useState } from "react";
import { SERVICE_WORKER_URL, UPDATE_CHECK_INTERVAL_MS } from "@/config/pwa";

function activate(worker: ServiceWorker) {
  worker.postMessage({ type: "SKIP_WAITING" });
}

/**
 * Installs the service worker and reports when a new version of the app is ready.
 * A page that just loaded is already the newest version, so an update found right then is
 * applied quietly. Only an app that stayed open for a while needs to ask for a refresh.
 */
export function useServiceWorker() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;

    let registration: ServiceWorkerRegistration | undefined;
    let pageIsFresh = true;
    let lastCheck = Date.now();
    let stopped = false;

    function handleReady(worker: ServiceWorker, quietly: boolean) {
      const isFirstInstall = !navigator.serviceWorker.controller;
      if (stopped || isFirstInstall) return;
      if (quietly) activate(worker);
      else setWaitingWorker(worker);
    }

    function watch(worker: ServiceWorker | null) {
      const quietly = pageIsFresh;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed") handleReady(worker, quietly);
      });
    }

    navigator.serviceWorker
      .register(SERVICE_WORKER_URL, { scope: "/", updateViaCache: "none" })
      .then((result) => {
        registration = result;
        if (result.waiting) handleReady(result.waiting, true);
        watch(result.installing);
        result.addEventListener("updatefound", () => watch(result.installing));
      })
      .catch((error) => console.warn("[PWA] The service worker could not start:", error));

    function checkForUpdate() {
      if (document.visibilityState !== "visible" || Date.now() - lastCheck < UPDATE_CHECK_INTERVAL_MS) return;
      lastCheck = Date.now();
      pageIsFresh = false;
      registration?.update().catch(() => {}); // Offline: the next check finds it
    }

    const timer = setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", checkForUpdate);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", checkForUpdate);
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (!waitingWorker) return;
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
    activate(waitingWorker);
  }, [waitingWorker]);

  return { updateReady: waitingWorker !== null, applyUpdate };
}
