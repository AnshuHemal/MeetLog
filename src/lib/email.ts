import { createHash } from "crypto";
import { siteConfig } from "@/config/site";
import { sendWithinDailyLimit, type PersonalLimit } from "@/lib/daily-email-limit";
import { buildEmail } from "@/lib/email-layout";
import { sendEmail } from "@/lib/mailer";

const CODES_A_DAY_PER_ADDRESS = 10;
/** More, because everybody in an office can have the same one. */
const CODES_A_DAY_PER_NETWORK = 40;

interface SendOTPEmailOptions {
  to: string;
  otp: string;
  type: "email-verification" | "sign-in" | "forget-password" | "change-email" | "delete-account";
  /** Where the request came from, if it is known. */
  ip?: string | null;
}

/** Scrambled, because the address may belong to somebody who never signed up. */
function getCodeLimit(kind: "address" | "network", value: string, max: number): PersonalLimit {
  return {
    key: `codes:${kind}:${createHash("sha256").update(value.toLowerCase()).digest("hex")}`,
    max,
    problem: "You have asked for too many codes today. Please try again tomorrow.",
  };
}

/** Throws when it could not be sent, with an EmailLimitError when there were too many today. */
export async function sendOTPEmail({ to, otp, type, ip }: SendOTPEmailOptions) {
  const limits = [getCodeLimit("address", to, CODES_A_DAY_PER_ADDRESS), ...(ip ? [getCodeLimit("network", ip, CODES_A_DAY_PER_NETWORK)] : [])];
  await sendWithinDailyLimit("codes", limits, () =>
    sendEmail({
      kind: "code",
      to,
      subject: getSubject(type),
      ...buildEmail({
        heading: getHeading(type),
        blocks: [
          { type: "paragraph", words: [getBody(type)] },
          { type: "code", code: otp },
        ],
        notes: [["This code expires in ", { strong: "10 minutes" }, "."], [getWarning(type)]],
      }),
    }),
  );
}

interface SendInviteEmailOptions {
  to: string;
  inviterName: string;
  workspaceName: string;
  /** What the person will be able to do, such as "Can add and edit meetings and tasks". It follows the word "You". */
  roleAbout: string;
  inviteUrl: string;
  /** How long the link works. */
  days: number;
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export async function sendInviteEmail({ to, inviterName, workspaceName, roleAbout, inviteUrl, days }: SendInviteEmailOptions) {
  await sendEmail({
    kind: "invitation",
    to,
    subject: `${inviterName} invited you to ${workspaceName} on ${siteConfig.name}`,
    ...buildEmail({
      heading: `Join ${workspaceName}`,
      blocks: [
        {
          type: "paragraph",
          words: [{ strong: inviterName }, " has invited you to ", { strong: workspaceName }, ` on ${siteConfig.name}, where the team keeps its meetings with transcripts, minutes and tasks. You ${lowerFirst(roleAbout)}.`],
        },
        { type: "button", label: "Open invitation", url: inviteUrl },
      ],
      notes: [["The invitation works for ", { strong: to }, " only, and for ", { strong: `${days} days` }, "."], ["If you weren't expecting this, you can safely ignore it."]],
    }),
  });
}

interface SendFailureEmailOptions {
  to: string;
  meetingTitle: string;
  workspaceName: string;
  reason: string;
  meetingUrl: string;
}

/** Tells the owner that a recording could not be transcribed. */
export async function sendFailureEmail({ to, meetingTitle, workspaceName, reason, meetingUrl }: SendFailureEmailOptions) {
  await sendWithinDailyLimit("messages", [], () =>
    sendEmail({
      kind: "notice",
      to,
      subject: `Transcription failed: "${meetingTitle}"`,
      ...buildEmail({
        heading: "Transcription failed",
        blocks: [
          { type: "paragraph", words: ["We could not transcribe ", { strong: meetingTitle }, " in ", { strong: workspaceName }, ", also after trying again."] },
          { type: "box", text: reason },
          { type: "button", label: "Open meeting", url: meetingUrl },
        ],
        notes: [["You can try again from the meeting, or upload the recording once more."]],
      }),
    }),
  );
}

function getSubject(type: SendOTPEmailOptions["type"]): string {
  switch (type) {
    case "email-verification": return `Verify your ${siteConfig.name} account`;
    case "sign-in":            return `Your ${siteConfig.name} sign-in code`;
    case "forget-password":    return `Reset your ${siteConfig.name} password`;
    case "change-email":       return `Confirm your new ${siteConfig.name} email`;
    case "delete-account":     return `Delete your ${siteConfig.name} account`;
  }
}

function getHeading(type: SendOTPEmailOptions["type"]): string {
  switch (type) {
    case "email-verification": return "Verify your email address";
    case "sign-in":            return "Your sign-in code";
    case "forget-password":    return "Reset your password";
    case "change-email":       return "Confirm your new email";
    case "delete-account":     return "Delete your account";
  }
}

function getBody(type: SendOTPEmailOptions["type"]): string {
  switch (type) {
    case "email-verification":
      return `Enter the code below to verify your email address and activate your ${siteConfig.name} account.`;
    case "sign-in":
      return `Enter the code below to sign in to your ${siteConfig.name} account.`;
    case "forget-password":
      return `Enter the code below to reset your ${siteConfig.name} password.`;
    case "change-email":
      return `Enter the code below to confirm your new email address on your ${siteConfig.name} account.`;
    case "delete-account":
      return `Enter the code below to delete your ${siteConfig.name} account and everything in it. This cannot be undone.`;
  }
}

/** What to do if somebody else asked for the code. */
function getWarning(type: SendOTPEmailOptions["type"]): string {
  return type === "delete-account"
    ? "If you didn't request this, someone else may be signed in to your account. Keep this code to yourself and change your password."
    : "If you didn't request this, you can safely ignore this email.";
}
