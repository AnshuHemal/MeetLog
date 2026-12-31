"use server";

import { z } from "zod";
import { authorizeMeeting } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { sendPushToUsers } from "@/lib/push/send";
import { watchTranscript } from "@/lib/push/transcript-alerts";
import { getUser } from "@/lib/session";

const MAX_DEVICES_PER_USER = 10;

/**
 * The server sends requests to this address, so only the push services of real browsers are
 * accepted. Anything else could point the server at a private address.
 */
const PUSH_SERVICES = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge on Android, Samsung Internet, Opera
  /\.push\.apple\.com$/, // Safari
  /\.push\.services\.mozilla\.com$/, // Firefox
  /\.notify\.windows\.com$/, // Edge on Windows
];

function isPushService(address: string): boolean {
  const url = URL.canParse(address) ? new URL(address) : null;
  return url?.protocol === "https:" && !url.port && !url.username && PUSH_SERVICES.some((host) => host.test(url.hostname));
}

const deviceSchema = z.object({
  endpoint: z.string().max(1000).refine(isPushService),
  p256dh: z.string().regex(/^[\w-]{87}$/), // 65 bytes
  auth: z.string().regex(/^[\w-]{22}$/), // 16 bytes
});

export type DeviceSubscription = z.infer<typeof deviceSchema>;

/** Turns notifications on for the signed-in person on this device. */
export async function saveDeviceAction(input: DeviceSubscription, options?: { sayHello?: boolean }): Promise<{ success: boolean }> {
  const user = await getUser();
  const device = deviceSchema.safeParse(input);
  if (!user || !device.success) return { success: false };

  const { endpoint, ...keys } = device.data;
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { endpoint, ...keys, userId: user.id },
    update: { ...keys, userId: user.id },
  });

  const oldDevices = await prisma.pushSubscription.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    skip: MAX_DEVICES_PER_USER,
    select: { id: true },
  });
  await prisma.pushSubscription.deleteMany({ where: { id: { in: oldDevices.map(({ id }) => id) } } });

  if (options?.sayHello) {
    await sendPushToUsers([user.id], {
      title: "Notifications are on",
      body: "You'll get a message here when a transcript is ready.",
      url: "/launch",
      tag: "notifications-on",
    });
  }
  return { success: true };
}

/** Knowing the full address is proof enough: only the device itself and this server have it. */
export async function removeDeviceAction(endpoint: string): Promise<void> {
  await prisma.pushSubscription.deleteMany({ where: { endpoint: String(endpoint) } });
}

/** After a new password: devices that were signed out must not get the titles of meetings anymore. */
export async function removeOtherDevicesAction(currentEndpoint: string | null): Promise<void> {
  const user = await getUser();
  if (!user) return;
  await prisma.pushSubscription.deleteMany({ where: { userId: user.id, endpoint: { not: String(currentEndpoint) } } });
}

/** For someone who did not start the transcription, but is waiting for it too. */
export async function watchTranscriptAction(meetingId: string): Promise<{ success: boolean }> {
  const access = await authorizeMeeting(meetingId, "VIEWER");
  if (!access.success) return { success: false };
  await watchTranscript(String(meetingId), access.user.id);
  return { success: true };
}
