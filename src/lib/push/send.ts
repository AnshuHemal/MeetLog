import { sendNotification, WebPushError } from "web-push";
import { siteConfig } from "@/config/site";
import { prisma } from "@/lib/prisma";
import { getVapidKeys } from "@/lib/push/vapid";

/** Shown by the service worker. See the "push" handler in src/lib/pwa/service-worker.js. */
export interface PushMessage {
  title: string;
  body: string;
  /** Path inside the app that opens when the notification is tapped. */
  url: string;
  /** A newer notification with the same tag replaces the older one. */
  tag: string;
}

interface Device {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

const KEEP_TRYING_SECONDS = 24 * 60 * 60; // For phones that are switched off
const REQUEST_TIMEOUT_MS = 10_000;
/** The push service's way of saying that the device no longer wants notifications. */
const GONE_STATUSES = [404, 410];

export async function sendPushToUsers(userIds: string[], message: PushMessage): Promise<void> {
  const keys = getVapidKeys();
  if (!keys || userIds.length === 0) return;

  const devices = await prisma.pushSubscription.findMany({ where: { userId: { in: userIds } } });
  await Promise.all(devices.map((device) => sendToDevice(device, message, keys)));
}

async function sendToDevice(device: Device, message: PushMessage, keys: { publicKey: string; privateKey: string }) {
  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(message),
      {
        // Apple refuses anything but a public https address or an email address here
        vapidDetails: { subject: siteConfig.author.url, ...keys },
        TTL: KEEP_TRYING_SECONDS,
        urgency: "high",
        timeout: REQUEST_TIMEOUT_MS,
      },
    );
  } catch (error) {
    if (error instanceof WebPushError && GONE_STATUSES.includes(error.statusCode)) {
      await prisma.pushSubscription.deleteMany({ where: { id: device.id } });
      return;
    }
    const { host } = new URL(device.endpoint); // The rest of the address is a secret
    console.error(`[PUSH] ${host} refused a notification:`, error instanceof Error ? error.message : error);
  }
}
