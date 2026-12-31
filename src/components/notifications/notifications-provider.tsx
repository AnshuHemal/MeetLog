"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { usePwa } from "@/components/pwa/pwa-provider";
import { OPEN_PATH_MESSAGE } from "@/config/pwa";
import { useMediaQuery } from "@/hooks/use-media-query";
import { confirmLeaving } from "@/lib/leave-guard";
import { checkPush, turnOffPush, turnOnPush } from "@/lib/pwa/push-subscription";

/**
 * - "hidden": not set up on the server, not possible in this browser, or not known yet
 * - "needs-install": iPhones only allow notifications for apps on the home screen
 * - "blocked": the person said no, and only the phone's settings can change that
 */
export type NotificationStatus = "hidden" | "needs-install" | "blocked" | "off" | "on";

interface NotificationsContextValue {
  status: NotificationStatus;
  isBusy: boolean;
  hasFailed: boolean;
  /** Asks for permission when needed. Resolves to whether notifications are on afterwards. */
  turnOn: () => Promise<boolean>;
  turnOff: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function useNotifications(): NotificationsContextValue {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error("useNotifications must be used within NotificationsProvider");
  return context;
}

const noSubscription = () => () => {};
const canReceivePush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isIphoneOrIpad = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

interface NotificationsProviderProps {
  /** Null when the server has no VAPID_PRIVATE_KEY. */
  publicKey: string | null;
  userId: string;
  children: React.ReactNode;
}

export function NotificationsProvider({ publicKey, userId, children }: NotificationsProviderProps) {
  const router = useRouter();
  const { openInstallSheet } = usePwa();
  const isStandalone = useMediaQuery("(display-mode: standalone)");
  const isSupported = useSyncExternalStore(noSubscription, canReceivePush, () => false);
  const isIos = useSyncExternalStore(noSubscription, isIphoneOrIpad, () => false);
  const [deviceStatus, setDeviceStatus] = useState<"blocked" | "off" | "on" | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    if (!publicKey || !isSupported) return;
    let isCurrent = true;

    async function refresh() {
      const isOn = await checkPush(publicKey!, userId).catch(() => false);
      if (isCurrent) setDeviceStatus(Notification.permission === "denied" ? "blocked" : isOn ? "on" : "off");
    }

    // The permission can be changed in the phone's settings while the app is in the background.
    const handleVisibility = () => document.visibilityState === "visible" && refresh();
    refresh();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      isCurrent = false;
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [publicKey, userId, isSupported]);

  // A notification was tapped while the app was already open.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    function handleMessage({ data }: MessageEvent) {
      if (data?.type !== OPEN_PATH_MESSAGE || !confirmLeaving()) return;
      router.push(data.path);
      router.refresh();
    }
    navigator.serviceWorker.addEventListener("message", handleMessage);
    return () => navigator.serviceWorker.removeEventListener("message", handleMessage);
  }, [router]);

  const status: NotificationStatus = !publicKey
    ? "hidden"
    : isIos && !isStandalone
      ? "needs-install"
      : isSupported && deviceStatus
        ? deviceStatus
        : "hidden";

  const turnOn = useCallback(async () => {
    if (status === "needs-install") {
      openInstallSheet();
      return false;
    }
    if (!publicKey) return false;

    setIsBusy(true);
    setHasFailed(false);
    try {
      const permission = await Notification.requestPermission(); // First, while the tap still counts
      if (permission !== "granted") {
        setDeviceStatus(permission === "denied" ? "blocked" : "off");
        return false;
      }
      const isOn = await turnOnPush(publicKey, userId);
      setDeviceStatus(isOn ? "on" : "off");
      setHasFailed(!isOn);
      return isOn;
    } catch (error) {
      console.warn("[PUSH] Could not turn on notifications:", error);
      setHasFailed(true);
      return false;
    } finally {
      setIsBusy(false);
    }
  }, [status, publicKey, userId, openInstallSheet]);

  const turnOff = useCallback(async () => {
    setIsBusy(true);
    setHasFailed(false);
    await turnOffPush().catch(() => {});
    setDeviceStatus("off");
    setIsBusy(false);
  }, []);

  const value = useMemo(() => ({ status, isBusy, hasFailed, turnOn, turnOff }), [status, isBusy, hasFailed, turnOn, turnOff]);
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}
