"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, AudioLines, BarChart2, CalendarX2, CircleCheck, Clock, Timer, UploadCloud } from "lucide-react";
import { FadeIn } from "@/components/motion/fade-in";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { AnalyticsFacts } from "@/lib/analytics/facts";
import { getStartPeriod, PERIODS, summarize, type AnalyticsSummary, type Period } from "@/lib/analytics/summary";
import { cn } from "@/lib/utils";
import { ColumnChart } from "./column-chart";
import { formatBucket, formatBucketTitle, formatHours, formatRange, QUIET_COLOR } from "./format";
import { RankedBars } from "./ranked-bars";
import { Segments } from "@/components/shared/segments";
import { SpeakingTime } from "./speaking-time";

interface AnalyticsClientProps {
  workspaceSlug: string;
  facts: AnalyticsFacts;
  /** Everyone but viewers. */
  canEdit: boolean;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const TIME_STEPS = [5 * MINUTE, 10 * MINUTE, 15 * MINUTE, 30 * MINUTE, ...[1, 2, 5, 10, 20, 50, 100, 200, 500].map((hours) => hours * HOUR)];
const COUNT_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

const noSubscription = () => () => {};

export function AnalyticsClient(props: AnalyticsClientProps) {
  // Weeks begin at midnight where the reader is. The server does not know that place.
  const isBrowser = useSyncExternalStore(noSubscription, () => true, () => false);

  return (
    <div className="@container/page w-full p-4 sm:p-6">
      {props.facts.meetings.length === 0 && props.facts.tasks.length === 0 ? (
        <EmptyState
          icon={BarChart2}
          title="Nothing to count yet"
          description="Your numbers appear here once the first meeting is transcribed."
          action={
            props.canEdit && (
              <Button asChild>
                <Link href={`/workspace/${props.workspaceSlug}/upload`}>
                  <UploadCloud className="size-4" /> Upload a meeting
                </Link>
              </Button>
            )
          }
        />
      ) : isBrowser ? (
        <Dashboard {...props} />
      ) : (
        <LoadingDashboard />
      )}
    </div>
  );
}

function Dashboard({ workspaceSlug, facts, canEdit }: AnalyticsClientProps) {
  const [now] = useState(() => new Date());
  const [period, setPeriod] = useState<Period>(() => getStartPeriod(facts, now));
  const summary = useMemo(() => summarize(facts, period, now), [facts, period, now]);
  const isEmpty = summary.current.meetings === 0 && summary.tasksTotal === 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">Last {period.label}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">{formatRange(summary.meetingTime[0].start, now)}</p>
        </div>
        <Segments
          label="Period"
          options={PERIODS.map(({ key, label }) => ({ value: key, label }))}
          value={period.key}
          onChange={(key) => setPeriod(PERIODS.find((option) => option.key === key) ?? period)}
        />
      </div>

      {isEmpty ? (
        <EmptyState
          bordered
          icon={CalendarX2}
          title={`No meetings in the last ${period.label}`}
          description="Choose a longer period to see older ones."
        />
      ) : (
        <>
          <Totals summary={summary} period={period} />
          <div className="grid gap-4 sm:gap-6 @4xl/page:grid-cols-12">
            <MeetingTimeCard summary={summary} period={period} />
            <TasksCard summary={summary} period={period} />
            {summary.meetingSpeakers.length > 0 && (
              <Card title="Speaking time" description="Estimated from the times in the transcripts." delay={0.15} width="large">
                <SpeakingTime summary={summary} workspaceSlug={workspaceSlug} canEdit={canEdit} />
              </Card>
            )}
            <OpenTasksCard summary={summary} workspaceSlug={workspaceSlug} />
          </div>
          <p className="text-center text-xs leading-5 text-muted-foreground">Meetings and tasks count on the day they were added to MeetLog.</p>
        </>
      )}
    </div>
  );
}

function Totals({ summary: { current, previous, tasksDone, tasksTotal }, period }: { summary: AnalyticsSummary; period: Period }) {
  const average = (totals: typeof current) => (totals.meetings > 0 ? totals.seconds / totals.meetings : 0);
  const before = `the ${period.label} before`;

  /** "2 more than the 3 months before" */
  const compare = (now: number, then: number, format: (value: number) => string, more: string, less: string) => {
    if (previous.meetings === 0) return `None in ${before}`;
    const difference = format(Math.abs(now - then));
    if (difference === format(0)) return `Same as ${before}`;
    return `${difference} ${now > then ? more : less} than ${before}`;
  };

  const tiles = [
    { icon: AudioLines, label: "Meetings", value: String(current.meetings), note: compare(current.meetings, previous.meetings, String, "more", "fewer") },
    { icon: Clock, label: "Recorded time", value: formatHours(current.seconds), note: compare(current.seconds, previous.seconds, formatHours, "more", "less") },
    { icon: Timer, label: "Average length", value: formatHours(average(current)), note: compare(average(current), average(previous), formatHours, "longer", "shorter") },
    {
      icon: CircleCheck,
      label: "Tasks done",
      value: tasksTotal > 0 ? `${tasksDone} of ${tasksTotal}` : "0",
      note: tasksTotal > 0 ? `${Math.round((tasksDone / tasksTotal) * 100)}% of the tasks from this period` : "No tasks in this period",
      progress: tasksTotal > 0 ? tasksDone / tasksTotal : undefined,
    },
  ];

  return (
    <dl className="grid grid-cols-2 gap-3 sm:gap-6 @4xl/page:grid-cols-4">
      {tiles.map(({ icon: Icon, label, value, note, progress }, index) => (
        <FadeIn key={label} delay={index * 0.04} className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <dt className="flex items-center justify-between gap-1 text-[13px] text-muted-foreground sm:gap-2 sm:text-sm">
            {label}
            <span aria-hidden className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary @sm/page:flex sm:size-9">
              <Icon className="size-4 sm:size-4.5" />
            </span>
          </dt>
          <dd>
            <span className="mt-2 block text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{value}</span>
            {progress !== undefined && (
              <span aria-hidden className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-primary/15">
                <span className="block h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${progress * 100}%` }} />
              </span>
            )}
            <span className="mt-1.5 block text-xs leading-4 text-muted-foreground text-pretty">{note}</span>
          </dd>
        </FadeIn>
      ))}
    </dl>
  );
}

function MeetingTimeCard({ summary: { meetingTime, current }, period }: { summary: AnalyticsSummary; period: Period }) {
  return (
    <Card title="Meeting time" description={`On average ${formatHours(current.seconds / period.count)} per ${period.unit}.`} delay={0.05} width="large">
      <ColumnChart
        key={period.key}
        caption={`Recorded meeting time for each ${period.unit} of the last ${period.label}`}
        series={[{ label: "Meeting time", color: "bg-primary" }]}
        steps={TIME_STEPS}
        formatTick={(seconds) => (seconds === 0 ? "0" : formatHours(seconds))}
        columns={meetingTime.map((bucket) => ({
          key: bucket.start.toISOString(),
          label: formatBucket(bucket, period),
          title: formatBucketTitle(bucket, period),
          values: [bucket.seconds],
          details: [
            bucket.meetings === 0
              ? "No meetings"
              : `${formatHours(bucket.seconds)} in ${bucket.meetings} ${bucket.meetings === 1 ? "meeting" : "meetings"}`,
          ],
        }))}
      />
    </Card>
  );
}

function TasksCard({ summary: { tasks, tasksTotal }, period }: { summary: AnalyticsSummary; period: Period }) {
  return (
    <Card title="Tasks" description={`By the ${period.unit} they came up, and what became of them.`} delay={0.1} width="small">
      {tasksTotal === 0 ? (
        <p className="py-14 text-center text-sm text-muted-foreground">No tasks in this period</p>
      ) : (
        <ColumnChart
          key={period.key}
          caption={`Tasks that came up in each ${period.unit} of the last ${period.label}, done and open`}
          series={[
            { label: "Done", color: "bg-primary" },
            { label: "Still open", color: QUIET_COLOR },
          ]}
          steps={COUNT_STEPS}
          formatTick={String}
          columns={tasks.map((bucket) => ({
            key: bucket.start.toISOString(),
            label: formatBucket(bucket, period),
            title: formatBucketTitle(bucket, period),
            values: [bucket.done, bucket.open],
            details: [`${bucket.done} done`, `${bucket.open} still open`],
          }))}
        />
      )}
    </Card>
  );
}

function OpenTasksCard({ summary: { openTasks, tasksTotal, meetingSpeakers }, workspaceSlug }: { summary: AnalyticsSummary; workspaceSlug: string }) {
  const isAlone = meetingSpeakers.length === 0;

  return (
    <Card title="Open tasks by person" description="From the meetings of this period." delay={0.2} width={isAlone ? "full" : "small"}>
      {openTasks.length === 0 ? (
        <p className="py-14 text-center text-sm text-muted-foreground">{tasksTotal > 0 ? "All tasks are done" : "No tasks in this period"}</p>
      ) : (
        <>
          <RankedBars
            items={openTasks.map(({ name, count }) => ({
              key: name ?? "",
              label: name ?? "Nobody by name",
              value: count,
              valueLabel: String(count),
              isMuted: name === null,
            }))}
          />
          <Link href={`/workspace/${workspaceSlug}/tasks`} className="mt-4 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline">
            Open the tasks board <ArrowRight className="size-3.5" />
          </Link>
        </>
      )}
    </Card>
  );
}

const CARD_WIDTHS = {
  large: "@4xl/page:col-span-7",
  small: "@4xl/page:col-span-5",
  full: "@4xl/page:col-span-12",
};

interface CardProps {
  title: string;
  description: string;
  delay: number;
  /** How much of a row it takes on a wide page. */
  width: keyof typeof CARD_WIDTHS;
  children: React.ReactNode;
}

function Card({ title, description, delay, width, children }: CardProps) {
  return (
    <FadeIn
      delay={delay}
      className={cn(
        "@container/card flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4 sm:p-6",
        CARD_WIDTHS[width],
      )}
    >
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <p className="mb-5 mt-0.5 text-sm text-muted-foreground">{description}</p>
      {children}
    </FadeIn>
  );
}

function LoadingDashboard() {
  return (
    <div aria-hidden className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <Skeleton className="h-13 w-48 rounded-xl" />
        <Skeleton className="h-11 w-72 rounded-xl" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-6 @4xl/page:grid-cols-4">
        {[0, 1, 2, 3].map((tile) => (
          <Skeleton key={tile} className="h-36 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 sm:gap-6 @4xl/page:grid-cols-12">
        <Skeleton className="h-96 rounded-2xl @4xl/page:col-span-7" />
        <Skeleton className="hidden h-96 rounded-2xl @4xl/page:col-span-5 @4xl/page:block" />
      </div>
    </div>
  );
}
