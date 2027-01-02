import { prisma } from "@/lib/prisma";

/** Brevo's free plan has 300 emails a day, which sign-in codes need too. Each address counts as one. */
const EMAILS_A_DAY = 200;

/** A limit for one person keeps somebody who just signed up from sending spam in our name. */
export interface PersonalLimit {
  /** What is counted, and for whom. */
  key: string;
  max: number;
  /** What the person reads when it is used up. */
  problem: string;
}

/**
 * Takes emails from what may be sent today. Returns what is wrong when there are not enough left.
 * It counts first and gives back what was too much, so that two requests at once cannot both get the last ones.
 */
export async function takeFromDailyLimit(personal: PersonalLimit, amount: number): Promise<string | null> {
  const day = new Date(new Date().toISOString().slice(0, 10));
  const limits = [personal, { key: "all", max: EMAILS_A_DAY, problem: "No more emails can be sent today. Please try again tomorrow." }];
  const counts = await prisma.$transaction([
    ...limits.map(({ key }) => prisma.dailyEmailCount.upsert({ where: { key_day: { key, day } }, create: { key, day, count: amount }, update: { count: { increment: amount } } })),
    prisma.dailyEmailCount.deleteMany({ where: { day: { lt: day } } }),
  ]);
  const exceeded = limits.find(({ max }, index) => (counts[index] as { count: number }).count > max);
  if (!exceeded) return null;
  await returnToDailyLimit(personal, amount);
  return exceeded.problem;
}

export async function returnToDailyLimit({ key }: Pick<PersonalLimit, "key">, amount: number): Promise<void> {
  await prisma.dailyEmailCount.updateMany({ where: { key: { in: [key, "all"] } }, data: { count: { decrement: amount } } });
}
