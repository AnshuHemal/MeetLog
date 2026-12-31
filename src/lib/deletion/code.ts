import { createHmac, timingSafeEqual } from "crypto";
import { generateOTP, OTP_EXPIRES_IN } from "@/lib/auth";
import { sendOTPEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";

/**
 * The emailed code that confirms deleting an account. It works for people with a password as
 * well as for those who sign in with Google or GitHub, and a borrowed device is not enough.
 */

const MAX_TRIES = 5;
const RESEND_AFTER_MS = 30_000;

export const getDeletionCodeKey = (userId: string) => `delete-account:${userId}`;

const scramble = (userId: string, code: string) =>
  createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "").update(`${userId}:${code}`).digest("hex");

/** Throws when the email could not be sent. */
export async function sendDeletionCode(user: { id: string; email: string }): Promise<void> {
  const identifier = getDeletionCodeKey(user.id);
  const recent = await prisma.verification.findFirst({
    where: { identifier, createdAt: { gt: new Date(Date.now() - RESEND_AFTER_MS) } },
    select: { id: true },
  });
  if (recent) return; // The one on its way still works

  const code = generateOTP();
  await prisma.$transaction([
    prisma.verification.deleteMany({ where: { identifier } }),
    prisma.verification.create({
      data: { identifier, value: `${scramble(user.id, code)}:0`, expiresAt: new Date(Date.now() + OTP_EXPIRES_IN * 1000) },
    }),
  ]);
  try {
    await sendOTPEmail({ to: user.email, otp: code, type: "delete-account" });
  } catch (error) {
    await prisma.verification.deleteMany({ where: { identifier } });
    throw error;
  }
}

/** Returns what is wrong with the code, or null when it is right. */
export async function findDeletionCodeProblem(userId: string, input: unknown): Promise<string | null> {
  const code = typeof input === "string" ? input.replace(/\s/g, "").toUpperCase() : "";
  const saved = await prisma.verification.findFirst({
    where: { identifier: getDeletionCodeKey(userId), expiresAt: { gt: new Date() } },
  });
  if (!saved) return "This code has expired. Please ask for a new one.";

  const [hash, tries] = saved.value.split(":");
  if (Number(tries) >= MAX_TRIES) return "There were too many wrong codes. Please ask for a new one.";

  // Counted before looking at the code, and only once per state, so many guesses at the same time do not help.
  const { count } = await prisma.verification.updateMany({
    where: { id: saved.id, value: saved.value },
    data: { value: `${hash}:${Number(tries) + 1}` },
  });
  const isRight = timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(scramble(userId, code), "hex"));
  return count === 1 && isRight ? null : "This code is not correct.";
}
