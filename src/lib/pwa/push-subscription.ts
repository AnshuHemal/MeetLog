import { PUSH_CHECK_INTERVAL_MS, PUSH_DEVICE_KEY } from "@/config/pwa";
import { removeDeviceAction, removeOtherDevicesAction, saveDeviceAction, type DeviceSubscription } from "@/lib/push/actions";

/** This device's side of notifications: registering with the phone's push service and our server. */

interface DeviceRecord {
  userId: string;
  savedAt: number;
}

function readRecord(): DeviceRecord | null {
  try {
    return JSON.parse(localStorage.getItem(PUSH_DEVICE_KEY) ?? "null");
  } catch {
    return null;
  }
}

async function getPushManager(): Promise<PushManager> {
  return (await navigator.serviceWorker.ready).pushManager;
}

function toBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64url.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function usesKey(subscription: PushSubscription, publicKey: string): boolean {
  const current = new Uint8Array(subscription.options.applicationServerKey ?? new ArrayBuffer(0));
  const wanted = toBytes(publicKey);
  return current.length === wanted.length && current.every((byte, index) => byte === wanted[index]);
}

async function saveOnServer(subscription: PushSubscription, userId: string, sayHello: boolean): Promise<boolean> {
  const { endpoint, keys } = subscription.toJSON();
  const device = { endpoint, p256dh: keys?.p256dh, auth: keys?.auth } as DeviceSubscription;
  const { success } = await saveDeviceAction(device, { sayHello });
  if (success) localStorage.setItem(PUSH_DEVICE_KEY, JSON.stringify({ userId, savedAt: Date.now() } satisfies DeviceRecord));
  return success;
}

/** The person has to allow notifications first. Returns false when the server did not accept it. */
export async function turnOnPush(publicKey: string, userId: string): Promise<boolean> {
  const manager = await getPushManager();
  let subscription = await manager.getSubscription();
  if (subscription && !usesKey(subscription, publicKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await manager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) });

  const saved = await saveOnServer(subscription, userId, true);
  if (!saved) await subscription.unsubscribe();
  return saved;
}

/** Without a service worker, "ready" would wait forever. */
async function findSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker?.getRegistration();
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

export async function turnOffPushOnOtherDevices(): Promise<void> {
  await removeOtherDevicesAction((await findSubscription())?.endpoint ?? null);
}

/** Also called when signing out, so the next person on this device does not get the messages. */
export async function turnOffPush(): Promise<void> {
  localStorage.removeItem(PUSH_DEVICE_KEY);
  const subscription = await findSubscription();
  if (!subscription) return;
  await Promise.allSettled([removeDeviceAction(subscription.endpoint), subscription.unsubscribe()]);
}

/**
 * Whether notifications are on for this person on this device. Push services sometimes replace
 * an address, so the server is told the current one once a day.
 */
export async function checkPush(publicKey: string, userId: string): Promise<boolean> {
  const subscription = await (await getPushManager()).getSubscription();
  if (!subscription) return false;

  const record = readRecord();
  const belongsToSomeoneElse = record !== null && record.userId !== userId;
  if (belongsToSomeoneElse || !usesKey(subscription, publicKey)) {
    await turnOffPush();
    return false;
  }
  if (!record || Date.now() - record.savedAt > PUSH_CHECK_INTERVAL_MS) return saveOnServer(subscription, userId, false);
  return true;
}
