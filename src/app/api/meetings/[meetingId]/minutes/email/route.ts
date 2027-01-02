import { NextResponse, type NextRequest } from "next/server";
import { authorizeMeeting } from "@/lib/access";
import { cleanName } from "@/lib/meeting-details/server";
import { sendMinutes } from "@/lib/minutes/email/server";
import { isEmailAddress } from "@/lib/email-address";
import { MAX_MESSAGE_LENGTH, MAX_PDF_BYTES, MAX_RECIPIENTS, MAX_SUBJECT_LENGTH, type MinutesEmailInput, type Recipient } from "@/lib/minutes/email/types";
import { readRecord } from "@/lib/minutes/record";
import { prisma } from "@/lib/prisma";

export const maxDuration = 60;

const refuse = (error: string, status = 400) => NextResponse.json({ error }, { status });

/**
 * Sends the current final MOM by email. The form has the field "email" (a MinutesEmailInput) and, if
 * wanted, the PDF, which only a browser can draw. Word is made here.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ meetingId: string }> }) {
  const { meetingId } = await params;
  const access = await authorizeMeeting(meetingId, "MEMBER");
  if (!access.success) return refuse(access.error, 403);

  const form = await request.formData().catch(() => null);
  const input = readInput(form?.get("email"));
  if (typeof input === "string") return refuse(input);
  const pdf = await readPdf(form?.get("pdf") ?? null);
  if (typeof pdf === "string") return refuse(pdf);
  if (!pdf && !input.withWord) return refuse("Please choose PDF or Word.");

  const version = await prisma.minutesVersion.findFirst({
    where: { number: input.version, minutes: { meetingId, finalizedAt: { not: null } } },
    select: { id: true, createdAt: true, recordJson: true, finalizedBy: { select: { name: true } }, minutes: { select: { versions: { orderBy: { number: "desc" }, take: 1, select: { number: true } } } } },
  });
  if (version?.minutes.versions[0].number !== input.version) return refuse("This is not the current final MOM any more. Please load the page again.", 409);

  const result = await sendMinutes({
    input,
    pdf,
    versionId: version.id,
    version: { number: input.version, finalizedAt: version.createdAt.toISOString(), finalizedBy: version.finalizedBy?.name ?? null },
    record: readRecord(version.recordJson),
    sender: access.user,
  });
  return "problem" in result ? refuse(result.problem, 503) : NextResponse.json({ success: true, refused: result.refused });
}

/** Returns what is wrong as a text. */
function readInput(field: unknown): MinutesEmailInput | string {
  let data: Partial<MinutesEmailInput> | null;
  try {
    data = JSON.parse(String(field));
  } catch {
    data = null;
  }
  if (!data || !/^[\w-]{36}$/.test(String(data.id)) || !Number.isInteger(data.version)) return "This email could not be read.";

  const recipients = new Map<string, Recipient>();
  for (const entry of Array.isArray(data.recipients) ? data.recipients : []) {
    const email = String(entry?.email ?? "").trim().toLowerCase();
    if (!isEmailAddress(email)) return `This is not an email address: ${email.slice(0, 80) || "(empty)"}`;
    recipients.set(email, { email, name: cleanName(entry.name) || null });
  }
  if (recipients.size === 0) return "Please enter at least one email address.";
  if (recipients.size > MAX_RECIPIENTS) return `An email can go to up to ${MAX_RECIPIENTS} addresses.`;

  const subject = typeof data.subject === "string" ? data.subject.replace(/[\s\p{Cc}]+/gu, " ").trim() : "";
  const message = typeof data.message === "string" ? data.message.trim() : "";
  if (!subject || subject.length > MAX_SUBJECT_LENGTH) return `Please enter a subject with up to ${MAX_SUBJECT_LENGTH} characters.`;
  if (!message || message.length > MAX_MESSAGE_LENGTH) return `Please enter a message with up to ${MAX_MESSAGE_LENGTH} characters.`;

  return { id: String(data.id), version: Number(data.version), recipients: [...recipients.values()], subject, message, withWord: data.withWord === true, sendsCopy: data.sendsCopy === true };
}

/** Parts of a PDF that can run something, or hide it. The ones we draw have none of them. */
const RISKY_PDF = /\/(JavaScript|JS|Launch|EmbeddedFile|OpenAction\s*<<|AA|ObjStm|URI|SubmitForm|RichMedia|Encrypt)\b/;

async function readPdf(field: unknown): Promise<Buffer | null | string> {
  if (field === null) return null;
  if (!(field instanceof File) || field.size > MAX_PDF_BYTES) return "The PDF is too large for an email. Please send the Word file instead.";
  const pdf = Buffer.from(await field.arrayBuffer());
  // Without the pictures, in which any word can appear by chance
  const structure = pdf.toString("latin1").replace(/stream\r?\n[\s\S]*?endstream/g, "");
  const isOurs = structure.startsWith("%PDF-") && !RISKY_PDF.test(structure);
  return isOurs ? pdf : "This PDF cannot be sent.";
}
