import nodemailer, { type Transporter } from "nodemailer";
import { siteConfig } from "@/config/site";

/** What an email is for. Only used in the log. */
export type EmailKind = "code" | "invitation" | "minutes" | "notice";

export interface Email {
  kind: EmailKind;
  to: string | string[];
  subject: string;
  text: string;
  /** With our frame around it. Left out for an email that should look like one a person has typed. */
  html?: string;
  /** Gets it too, without the others seeing it. */
  bcc?: string;
  /** Who gets the answers, when it is sent for a person. Their name is shown next to ours. */
  sender?: { name: string; email: string };
  attachments?: { filename: string; content: Buffer; contentType: string }[];
}

/** Nothing more can be sent today. Its message is meant for people. */
export class EmailLimitError extends Error {}

export const NO_EMAILS_LEFT = "No more emails can be sent today. Please try again tomorrow.";

const TRIES = 2;
const RETRY_AFTER_MS = 1_000;
const TLS_PORT = 465;

let transporter: Transporter | undefined;

/** Made when the first email is sent, so that the app also starts and builds without these settings. */
function getTransporter(): Transporter {
  if (transporter) return transporter;
  const { MAIL_HOST, MAIL_USER, MAIL_PASSWORD } = process.env;
  if (!MAIL_HOST || !MAIL_USER || !MAIL_PASSWORD) throw new Error("MAIL_HOST, MAIL_USER and MAIL_PASSWORD have to be set to send emails.");

  const port = Number(process.env.MAIL_PORT || TLS_PORT);
  transporter = nodemailer.createTransport({
    host: MAIL_HOST,
    port,
    // Encrypted from the start on this port. On the others it has to switch before we sign in.
    secure: port === TLS_PORT,
    requireTLS: port !== TLS_PORT,
    // Shorter than the hosting service waits for us
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    auth: { user: MAIL_USER, pass: MAIL_PASSWORD },
  });
  return transporter;
}

function getFrom(sender: Email["sender"]) {
  const from = process.env.MAIL_FROM || `${siteConfig.name} <${process.env.MAIL_USER}>`;
  return sender ? { name: `${sender.name} via ${siteConfig.name}`, address: from.match(/<([^>]+)>/)?.[1] ?? from } : from;
}

/** What Nodemailer adds to an error. */
interface MailError {
  code?: string;
  originalCode?: string;
  responseCode?: number;
  response?: string;
  timeoutType?: string;
}

const NOT_CONNECTED = ["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "CONNECT_TIMEOUT", "GREETING_TIMEOUT"];

/** Only when the server certainly does not have the email. Otherwise people could get it twice. */
function canTryAgain({ code, originalCode, timeoutType, responseCode = 0 }: MailError): boolean {
  if (code === "EAUTH") return false; // More tries would only get the account locked
  return code === "EDNS" || NOT_CONNECTED.includes(timeoutType ?? originalCode ?? "") || (responseCode >= 400 && responseCode < 500);
}

/** Gmail answers "550 5.4.5 Daily user sending limit exceeded", and then refuses everything for up to a day. */
const isLimitReached = ({ response = "" }: MailError) => /\b5\.4\.5\b/.test(response);

/** One line for each email in the log of the hosting service, without addresses, subject or text. */
function report(problem: MailError | null, { kind, to, bcc }: Email, startedAt: number, tries: number) {
  const line = `[EMAIL] ${problem ? "failed" : "sent"}: ${kind}, ${[to, bcc ?? []].flat().length} receivers, ${Date.now() - startedAt} ms, ${tries} ${tries === 1 ? "try" : "tries"}`;
  if (!problem) return console.log(line);
  const reason = [problem.code, problem.timeoutType ?? problem.originalCode, problem.response?.match(/^\d{3}([ -]\d\.\d+\.\d+)?/)?.[0]].filter(Boolean).join(", ");
  console.error(`${line}, ${reason || (problem instanceof Error ? problem.message : "unknown reason")}`);
}

/** Returns the addresses that were refused, if others were accepted. Throws when nobody gets it. */
export async function sendEmail(email: Email): Promise<string[]> {
  const { kind, sender, ...content } = email;
  const startedAt = Date.now();
  for (let tries = 1; ; tries++) {
    try {
      const { rejected } = await getTransporter().sendMail({
        ...content,
        from: getFrom(sender),
        ...(sender && { replyTo: { name: sender.name, address: sender.email } }),
        // Keeps out-of-office answers away from emails that nobody has written
        ...((kind === "code" || kind === "notice") && { headers: { "Auto-Submitted": "auto-generated" } }),
      });
      report(null, email, startedAt, tries);
      return rejected ?? [];
    } catch (error) {
      const problem = error as MailError;
      if (tries < TRIES && canTryAgain(problem)) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
        continue;
      }
      report(problem, email, startedAt, tries);
      throw isLimitReached(problem) ? new EmailLimitError(NO_EMAILS_LEFT) : error;
    }
  }
}
