import nodemailer from "nodemailer";
import { siteConfig } from "@/config/site";
import { buildEmail } from "@/lib/email-layout";
import { escapeHtml } from "@/lib/meeting-export/html";

const transporter = nodemailer.createTransport({
  host: "smtp-relay.brevo.com",
  port: 587,
  secure: false,
  // Shorter than the hosting service waits for us
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 30_000,
  auth: {
    user: process.env.BREVO_SMTP_USER,
    pass: process.env.BREVO_SMTP_PASS,
  },
});

const FROM =
  process.env.EMAIL_FROM ?? `${siteConfig.name} <noreply@meetlog.app>`;

interface Email {
  to: string | string[];
  subject: string;
  /** With our frame around it. Left out for an email that should look like one a person has typed. */
  html?: string;
  text?: string;
  /** Gets it too, without the others seeing it. */
  bcc?: string;
  /** Who gets the answers, when it is sent for a person. Their name is shown next to ours. */
  sender?: { name: string; email: string };
  attachments?: { filename: string; content: Buffer; contentType: string }[];
}

/** Returns the addresses that were refused, if others were accepted. Throws when nobody gets it. */
export async function sendEmail({ sender, ...email }: Email): Promise<string[]> {
  const from = sender ? { name: `${sender.name} via ${siteConfig.name}`, address: FROM.match(/<([^>]+)>/)?.[1] ?? FROM } : FROM;
  try {
    const { rejected } = await transporter.sendMail({ ...email, from, ...(sender && { replyTo: { name: sender.name, address: sender.email } }) });
    return rejected;
  } catch (error) {
    console.error("[SMTP Error]", error);
    throw error;
  }
}

interface SendOTPEmailOptions {
  to: string;
  otp: string;
  type: "email-verification" | "sign-in" | "forget-password" | "change-email" | "delete-account";
}

export async function sendOTPEmail({ to, otp, type }: SendOTPEmailOptions) {
  await sendEmail({
    to,
    subject: getSubject(type),
    html: buildOTPEmailHTML({ otp, type }),
  });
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

export async function sendInviteEmail({ to, inviterName, workspaceName, ...details }: SendInviteEmailOptions) {
  await sendEmail({
    to,
    subject: `${inviterName} invited you to ${workspaceName} on ${siteConfig.name}`,
    html: buildInviteEmailHTML({ to: escapeHtml(to), inviterName: escapeHtml(inviterName), workspaceName: escapeHtml(workspaceName), ...details }),
  });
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

function buildOTPEmailHTML({
  otp,
  type,
}: {
  otp: string;
  type: SendOTPEmailOptions["type"];
}): string {
  const heading = getHeading(type);
  const body    = getBody(type);

  return buildEmail({
    title: heading,
    body: `
            <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#18181b;">${heading}</h1>
            <p style="margin:0 0 28px;font-size:14px;line-height:1.6;color:#71717a;">${body}</p>
            <table cellpadding="0" cellspacing="0" style="margin:0 auto 28px;">
              <tr>
                <td style="background:#f4f4f5;border-radius:12px;padding:16px 24px;">
                  <span style="font-size:28px;font-weight:800;letter-spacing:6px;color:#18181b;font-family:'Courier New',monospace;">${otp}</span>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 8px;font-size:13px;color:#a1a1aa;">This code expires in <strong style="color:#71717a;">10 minutes</strong>.</p>
            <p style="margin:0;font-size:13px;color:#a1a1aa;">${getWarning(type)}</p>
    `,
  });
}

function buildInviteEmailHTML({ to, inviterName, workspaceName, roleAbout, inviteUrl, days }: SendInviteEmailOptions): string {
  return buildEmail({
    title: `You're invited to ${workspaceName}`,
    body: `
            <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#18181b;">You're invited to ${workspaceName}</h1>
            <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#71717a;">
              <strong style="color:#18181b;">${inviterName}</strong> has invited you to join
              <strong style="color:#18181b;">${workspaceName}</strong> on ${siteConfig.name}, where the team keeps its meetings with transcripts, minutes and tasks. You ${roleAbout.charAt(0).toLowerCase() + roleAbout.slice(1)}.
            </p>
            <table cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
              <tr>
                <td style="border-radius:10px;background:#18181b;">
                  <a href="${inviteUrl}"
                     style="display:inline-block;padding:14px 28px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">
                    Open invitation
                  </a>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#a1a1aa;">It works for <strong style="color:#71717a;">${to}</strong> only, and for <strong style="color:#71717a;">${days} days</strong>.</p>
            <p style="margin:0;font-size:13px;color:#a1a1aa;">If you weren't expecting this, you can safely ignore it.</p>
    `,
  });
}
