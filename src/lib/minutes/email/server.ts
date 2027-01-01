import { Packer } from "docx";
import { sendEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { getContent } from "../export/content";
import { createWord } from "../export/word";
import type { MinutesRecord } from "../record";
import { buildMinutesEmail } from "./content";
import type { AddressBook, MinutesEmailInput, Recipient, SentEmail } from "./types";

/**
 * Brevo's free plan has 300 emails a day, which sign-in codes need too. Each address counts as one.
 * The limit for a person also keeps somebody who just signed up from sending spam in our name.
 */
const EMAILS_A_DAY = 200;
const EMAILS_A_DAY_PER_PERSON = 50;

const MAX_SUGGESTIONS = 12;
const EARLIER_EMAILS = 100;
const WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const readRecipients = (json: string) => JSON.parse(json) as Recipient[];
const isSame = (a: string | null, b: string) => a?.trim().toLowerCase() === b.trim().toLowerCase();

export async function loadSentEmails(meetingId: string, version: number): Promise<SentEmail[]> {
  const rows = await prisma.minutesEmail.findMany({
    where: { sentAt: { not: null }, version: { number: version, minutes: { meetingId } } },
    orderBy: { sentAt: "desc" },
    select: { id: true, sentAt: true, recipientsJson: true, sentBy: { select: { name: true } } },
  });
  return rows.map(({ id, sentAt, recipientsJson, sentBy }) => ({ id, sentAt: sentAt!.toISOString(), sentBy: sentBy?.name ?? null, recipients: readRecipients(recipientsJson) }));
}

/** Addresses that were used before come back by name, so that they only have to be typed once. */
export async function loadAddressBook(workspaceId: string, { attendees }: MinutesRecord, ownEmail: string): Promise<AddressBook> {
  const [members, emails] = await Promise.all([
    prisma.user.findMany({ where: { workspaceMembers: { some: { workspaceId } } }, select: { name: true, email: true }, orderBy: { name: "asc" } }),
    prisma.minutesEmail.findMany({
      where: { sentAt: { not: null }, version: { minutes: { meeting: { workspaceId } } } },
      orderBy: { sentAt: "desc" },
      take: EARLIER_EMAILS,
      select: { recipientsJson: true },
    }),
  ]);
  const known: Recipient[] = [...emails.flatMap(({ recipientsJson }) => readRecipients(recipientsJson)), ...members];

  const people = attendees
    .map(({ name }) => ({ name, email: known.find((person) => isSame(person.name, name))?.email ?? "" }))
    .filter(({ email }) => !isSame(email, ownEmail));
  const used = new Set([ownEmail.toLowerCase(), ...people.map(({ email }) => email.toLowerCase())]);
  const others = known.filter(({ email }) => !used.has(email.toLowerCase()) && used.add(email.toLowerCase())).slice(0, MAX_SUGGESTIONS);
  return { attendees: people, others };
}

/** Counts first and gives back what was too much, so that two requests at once cannot both get the last ones. */
async function takeFromLimit(userId: string, amount: number): Promise<string | null> {
  const day = new Date(new Date().toISOString().slice(0, 10));
  const limits = [
    { key: `user:${userId}`, max: EMAILS_A_DAY_PER_PERSON, problem: `You can send a MOM to ${EMAILS_A_DAY_PER_PERSON} addresses a day. Please try again tomorrow, or download it.` },
    { key: "all", max: EMAILS_A_DAY, problem: "No more emails can be sent today. Please try again tomorrow, or download the MOM." },
  ];
  const counts = await prisma.$transaction([
    ...limits.map(({ key }) => prisma.dailyEmailCount.upsert({ where: { key_day: { key, day } }, create: { key, day, count: amount }, update: { count: { increment: amount } } })),
    prisma.dailyEmailCount.deleteMany({ where: { day: { lt: day } } }),
  ]);
  const exceeded = limits.find(({ max }, index) => (counts[index] as { count: number }).count > max);
  if (!exceeded) return null;
  await returnToLimit(userId, amount);
  return exceeded.problem;
}

async function returnToLimit(userId: string, amount: number): Promise<void> {
  await prisma.dailyEmailCount.updateMany({ where: { key: { in: [`user:${userId}`, "all"] } }, data: { count: { decrement: amount } } });
}

interface EmailJob {
  input: MinutesEmailInput;
  pdf: Buffer | null;
  versionId: string;
  finalizedAt: Date;
  record: MinutesRecord;
  sender: { id: string; name: string; email: string };
}

type SendResult = { refused: string[] } | { problem: string };

/** Sends a final MOM to everybody in one email, so that they can also answer each other. */
export async function sendMinutes({ input, pdf, versionId, finalizedAt, record, sender }: EmailJob): Promise<SendResult> {
  const { id, recipients, subject, message, withWord } = input;
  const cc = input.sendsCopy && !recipients.some(({ email }) => isSame(email, sender.email)) ? sender.email : undefined;

  const { count } = await prisma.minutesEmail.createMany({ data: { id, versionId, sentById: sender.id, recipientsJson: JSON.stringify(recipients) }, skipDuplicates: true });
  if (count === 0) {
    const earlier = await prisma.minutesEmail.findFirst({ where: { id, versionId, sentById: sender.id }, select: { sentAt: true } });
    return earlier?.sentAt ? { refused: [] } : { problem: "This email is already on its way. Please look at the list in a moment." };
  }

  const amount = recipients.length + (cc ? 1 : 0);
  const giveUp = async (problem: string): Promise<SendResult> => {
    await prisma.minutesEmail.deleteMany({ where: { id } });
    return { problem };
  };
  const limitProblem = await takeFromLimit(sender.id, amount);
  if (limitProblem) return giveUp(limitProblem);

  let refused: string[];
  try {
    const content = getContent(record, { number: input.version, finalizedAt: finalizedAt.toISOString() });
    refused = await sendEmail({
      to: recipients.map(({ email }) => email),
      cc,
      subject,
      sender,
      ...buildMinutesEmail(content, message, sender.name),
      attachments: [
        ...(pdf ? [{ filename: `${content.fileName}.pdf`, content: pdf, contentType: "application/pdf" }] : []),
        ...(withWord ? [{ filename: `${content.fileName}.docx`, content: await Packer.toBuffer(createWord(content)), contentType: WORD_TYPE }] : []),
      ],
    });
  } catch (error) {
    console.error("[MINUTES EMAIL] Could not be sent:", error instanceof Error ? error.message : error);
    await returnToLimit(sender.id, amount);
    return giveUp("The email could not be sent. Please check the addresses and try again in a few minutes.");
  }

  // It is out now, whatever happens here
  const reached = recipients.filter(({ email }) => !refused.some((address) => isSame(address, email)));
  await prisma.minutesEmail
    .update({ where: { id }, data: { sentAt: new Date(), recipientsJson: JSON.stringify(reached) } })
    .catch((error) => console.error("[MINUTES EMAIL] Sent, but not noted:", error));
  return { refused };
}
