"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, BarChart2, CalendarX2, UploadCloud } from "lucide-react";
import { FadeIn } from "@/components/motion/fade-in";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { AnalyticsFacts } from "@/lib/analytics/facts";
import { getStartPeriod, PERIODS, summarize, type AnalyticsSummary, type Period } from "@/lib/analytics/summary";
import { cn } from "@/lib/utils";
import { ColumnChart } from "./column-chart";
import { formatBucket, formatBucketTitle, formatHours, QUIET_COLOR } from "./format";
import { RankedBars } from "./ranked-bars";
import { Segments } from "./segments";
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
    <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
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
    <div className="space-y-5 sm:space-y-6">
      <Segments
        label="Period"
        options={PERIODS.map(({ key, label }) => ({ value: key, label }))}
        value={period.key}
        onChange={(key) => setPeriod(PERIODS.find((option) => option.key === key) ?? period)}
      />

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
          <div className="grid gap-5 sm:gap-6 lg:grid-cols-2">
            <MeetingTimeCard summary={summary} period={period} />
            <TasksCard summary={summary} period={period} />
            {summary.meetingSpeakers.length > 0 && (
              <Card title="Speaking time" description="Estimated from the times in the transcripts." delay={0.15}>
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
    { label: "Meetings", value: String(current.meetings), note: compare(current.meetings, previous.meetings, String, "more", "fewer") },
    { label: "Recorded time", value: formatHours(current.seconds), note: compare(current.seconds, previous.seconds, formatHours, "more", "less") },
    { label: "Average length", value: formatHours(average(current)), note: compare(average(current), average(previous), formatHours, "longer", "shorter") },
    {
      label: "Tasks done",
      value: tasksTotal > 0 ? `${tasksDone} of ${tasksTotal}` : "0",
      note: tasksTotal > 0 ? `${Math.round((tasksDone / tasksTotal) * 100)}% of the tasks from this period` : "No tasks in this period",
    },
  ];

  return (
    <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {tiles.map(({ label, value, note }, index) => (
        <FadeIn key={label} delay={index * 0.04} className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd>
            <span className="mt-1 block text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{value}</span>
            <span className="mt-1.5 block text-xs leading-4 text-muted-foreground text-pretty">{note}</span>
          </dd>
        </FadeIn>
      ))}
    </dl>
  );
}

function MeetingTimeCard({ summary: { meetingTime, current }, period }: { summary: AnalyticsSummary; period: Period }) {
  return (
    <Card title="Meeting time" description={`On average ${formatHours(current.seconds / period.count)} per ${period.unit}.`} delay={0.05}>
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
    <Card title="Tasks" description={`By the ${period.unit} they came up, and what became of them.`} delay={0.1}>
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

function OpenTasksCard({ summary: { openTasks, tasksTotal }, workspaceSlug }: { summary: AnalyticsSummary; workspaceSlug: string }) {
  return (
    <Card title="Open tasks by person" description="From the meetings of this period." delay={0.2}>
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

interface CardProps {
  title: string;
  description: string;
  delay: number;
  children: React.ReactNode;
}

function Card({ title, description, delay, children }: CardProps) {
  return (
    <FadeIn delay={delay} className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <p className="mb-5 mt-0.5 text-sm text-muted-foreground">{description}</p>
      {children}
    </FadeIn>
  );
}

function LoadingDashboard() {
  return (
    <div aria-hidden className="space-y-5 sm:space-y-6">
      <Skeleton className="h-11 w-72 rounded-xl" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((tile) => (
          <Skeleton key={tile} className="h-31 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-5 sm:gap-6 lg:grid-cols-2">
        {[0, 1].map((card) => (
          <Skeleton key={card} className={cn("h-80 rounded-2xl", card === 1 && "max-lg:hidden")} />
        ))}
      </div>
    </div>
  );
}
