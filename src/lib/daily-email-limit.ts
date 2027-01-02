import { EmailLimitError, NO_EMAILS_LEFT } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";

/**
 * A Gmail account may send 500 emails a day, and is blocked for up to a day after that. Each address
 * counts as one. Sign-in codes have their own share, so that minutes and invitations cannot use it up.
 */
const SHARES = { messages: 300, codes: 180 };

type Share = keyof typeof SHARES;

/** A limit for one person keeps somebody who just signed up from sending spam in our name. */
export interface PersonalLimit {
  /** What is counted, and for whom. */
  key: string;
  max: number;
  /** What the person reads when it is used up. */
  problem: string;
}

interface Emails {
  share: Share;
  personal: PersonalLimit[];
  amount: number;
}

/**
 * Takes emails from what may be sent today. Returns what is wrong when there are not enough left.
 * It counts first and gives back what was too much, so that two requests at once cannot both get the last ones.
 */
export async function takeFromDailyLimit(emails: Emails): Promise<string | null> {
  const { share, personal, amount } = emails;
  const day = new Date(new Date().toISOString().slice(0, 10));
  const limits = [...personal, { key: share, max: SHARES[share], problem: NO_EMAILS_LEFT }];
  const counts = await prisma.$transaction([
    ...limits.map(({ key }) => prisma.dailyEmailCount.upsert({ where: { key_day: { key, day } }, create: { key, day, count: amount }, update: { count: { increment: amount } } })),
    prisma.dailyEmailCount.deleteMany({ where: { day: { lt: day } } }),
  ]);
  const exceeded = limits.find(({ max }, index) => (counts[index] as { count: number }).count > max);
  if (!exceeded) return null;
  await returnToDailyLimit(emails);
  return exceeded.problem;
}

export async function returnToDailyLimit({ share, personal, amount }: Emails): Promise<void> {
  const keys = [share, ...personal.map(({ key }) => key)];
  await prisma.dailyEmailCount.updateMany({ where: { key: { in: keys } }, data: { count: { decrement: amount } } });
}

/** Sends one email that counts. Throws an EmailLimitError when there are none left. */
export async function sendWithinDailyLimit(share: Share, personal: PersonalLimit[], send: () => Promise<unknown>): Promise<void> {
  const emails = { share, personal, amount: 1 };
  const problem = await takeFromDailyLimit(emails);
  if (problem) throw new EmailLimitError(problem);
  try {
    await send();
  } catch (error) {
    await returnToDailyLimit(emails);
    throw error;
  }
}
