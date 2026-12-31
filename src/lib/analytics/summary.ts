import type { AnalyticsFacts, MeetingFact, SpeakerFact, TaskFact } from "@/lib/analytics/facts";

export const PERIODS = [
  { key: "4w", label: "4 weeks", unit: "week", count: 4 },
  { key: "3m", label: "3 months", unit: "week", count: 13 },
  { key: "12m", label: "12 months", unit: "month", count: 12 },
] as const;

export type Period = (typeof PERIODS)[number];

/** One column of a chart: a week from Monday to Sunday, or a calendar month. */
export interface Bucket {
  start: Date;
  /** The first moment after it. */
  end: Date;
}

export interface Totals {
  meetings: number;
  seconds: number;
}

export interface MeetingSpeakers {
  id: string;
  title: string;
  at: Date;
  /** The one who spoke most comes first. Shares add up to 1. */
  speakers: { name: string; seconds: number; share: number }[];
}

export interface AnalyticsSummary {
  current: Totals;
  /** The same length of time just before, up to the same day and hour. */
  previous: Totals;
  tasksDone: number;
  tasksTotal: number;
  meetingTime: (Bucket & Totals)[];
  tasks: (Bucket & { done: number; open: number })[];
  people: { name: string; seconds: number; meetings: number }[];
  /** Share of the speaking time that belongs to nobody known by name, from 0 to 1. */
  unnamedShare: number;
  meetingSpeakers: MeetingSpeakers[];
  /** Open tasks per person. The name is null for tasks that nobody has. */
  openTasks: { name: string | null; count: number }[];
}

const shiftDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, date.getHours(), date.getMinutes(), date.getSeconds());

/** Uses calendar days, not 24-hour steps, so summer time and a new year change nothing. */
export function getBuckets({ unit, count }: Period, now: Date): Bucket[] {
  const [year, month, day] = [now.getFullYear(), now.getMonth(), now.getDate()];
  const monday = day - ((now.getDay() + 6) % 7);
  const startOf = (index: number) =>
    unit === "week" ? new Date(year, month, monday + (index - count + 1) * 7) : new Date(year, month + index - count + 1, 1);

  return Array.from({ length: count }, (_, index) => ({ start: startOf(index), end: startOf(index + 1) }));
}

function getPreviousRange({ unit, count }: Period, start: Date, now: Date): Bucket {
  if (unit === "week") return { start: shiftDays(start, -7 * count), end: shiftDays(now, -7 * count) };
  const monthsBack = (date: Date) => {
    const lastDay = new Date(date.getFullYear(), date.getMonth() - count + 1, 0).getDate(); // February 29
    return new Date(date.getFullYear(), date.getMonth() - count, Math.min(date.getDate(), lastDay), date.getHours(), date.getMinutes());
  };
  return { start: monthsBack(start), end: monthsBack(now) };
}

const isWithin = (at: string, { start, end }: Bucket) => {
  const time = Date.parse(at);
  return time >= start.getTime() && time < end.getTime();
};

const addUp = (meetings: MeetingFact[]): Totals => ({
  meetings: meetings.length,
  seconds: meetings.reduce((total, { seconds }) => total + seconds, 0),
});

export function summarize(facts: AnalyticsFacts, period: Period, now: Date): AnalyticsSummary {
  const buckets = getBuckets(period, now);
  const range = { start: buckets[0].start, end: buckets[buckets.length - 1].end };
  const previousRange = getPreviousRange(period, range.start, now);

  const meetings = facts.meetings.filter(({ at }) => isWithin(at, range));
  const tasks = facts.tasks.filter(({ at }) => isWithin(at, range));

  return {
    current: addUp(meetings),
    previous: addUp(facts.meetings.filter(({ at }) => isWithin(at, previousRange))),
    tasksDone: tasks.filter(({ isDone }) => isDone).length,
    tasksTotal: tasks.length,
    meetingTime: buckets.map((bucket) => ({ ...bucket, ...addUp(meetings.filter(({ at }) => isWithin(at, bucket))) })),
    tasks: buckets.map((bucket) => {
      const created = tasks.filter(({ at }) => isWithin(at, bucket));
      const done = created.filter(({ isDone }) => isDone).length;
      return { ...bucket, done, open: created.length - done };
    }),
    ...getSpeakingTime(meetings),
    openTasks: countOpenTasks(tasks),
  };
}

/** The shortest period that has something to show, but not less than three months. */
export function getStartPeriod(facts: AnalyticsFacts, now: Date): Period {
  const [, threeMonths, twelveMonths] = PERIODS;
  const hasMeetings = facts.meetings.some(({ at }) => Date.parse(at) >= getBuckets(threeMonths, now)[0].start.getTime());
  return hasMeetings ? threeMonths : twelveMonths;
}

const toKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

function getSpeakingTime(meetings: MeetingFact[]): Pick<AnalyticsSummary, "people" | "unnamedShare" | "meetingSpeakers"> {
  const people = new Map<string, { name: string; seconds: number; meetings: number }>();
  let total = 0;
  let unnamed = 0;

  const meetingSpeakers = meetings.flatMap(({ id, title, at, speakers }) => {
    const merged = mergeByName(speakers);
    const seconds = merged.reduce((sum, speaker) => sum + speaker.seconds, 0);
    if (seconds === 0) return [];
    total += seconds;

    for (const speaker of merged) {
      if (!speaker.isNamed) {
        unnamed += speaker.seconds;
        continue;
      }
      const person = people.get(toKey(speaker.name)) ?? { name: speaker.name, seconds: 0, meetings: 0 };
      person.seconds += speaker.seconds;
      person.meetings += 1;
      people.set(toKey(speaker.name), person);
    }
    return [{ id, title, at: new Date(at), speakers: merged.map((speaker) => ({ ...speaker, share: speaker.seconds / seconds })) }];
  });

  return {
    people: [...people.values()].sort((a, b) => b.seconds - a.seconds),
    unnamedShare: total > 0 ? unnamed / total : 0,
    meetingSpeakers,
  };
}

/** Someone can have been split into two speakers and given the same name twice. */
function mergeByName(speakers: SpeakerFact[]): SpeakerFact[] {
  const merged = new Map<string, SpeakerFact>();
  for (const speaker of speakers) {
    const known = merged.get(toKey(speaker.name));
    if (known) known.seconds += speaker.seconds;
    else merged.set(toKey(speaker.name), { ...speaker });
  }
  return [...merged.values()].filter(({ seconds }) => seconds > 0).sort((a, b) => b.seconds - a.seconds);
}

function countOpenTasks(tasks: TaskFact[]): AnalyticsSummary["openTasks"] {
  const counts = new Map<string | null, { name: string | null; count: number }>();
  for (const { assignee, isDone } of tasks) {
    if (isDone) continue;
    const key = assignee && toKey(assignee);
    const entry = counts.get(key) ?? { name: assignee, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  // Nobody comes last, however many tasks that are.
  return [...counts.values()].sort((a, b) => Number(a.name === null) - Number(b.name === null) || b.count - a.count);
}
