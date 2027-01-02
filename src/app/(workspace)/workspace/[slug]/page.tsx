import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Clock, Video, Plus, RefreshCw } from "lucide-react";
import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { FadeIn } from "@/components/motion/fade-in";
import { WorkspaceTopbar } from "./_components/workspace-topbar";
import { EditorsOnly } from "@/components/shared/editors-only";
import { Button } from "@/components/ui/button";
import { MeetingsList } from "./_components/meetings-list";
import { InstallSuggestion } from "@/components/pwa/install-suggestion";

interface WorkspacePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: WorkspacePageProps): Promise<Metadata> {
  const { slug } = await params;
  const workspace = await prisma.workspace.findUnique({
    where: { slug },
    select: { name: true },
  });
  return { title: workspace ? `${workspace.name} — Dashboard` : "Workspace Dashboard" };
}

import { formatDurationHuman } from "@/lib/time-utils";

function formatDuration(seconds: number): string {
  return formatDurationHuman(seconds);
}

export default async function WorkspacePage({ params }: WorkspacePageProps) {
  const { slug } = await params;
  const user = await requireUser();

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspace: { slug } },
    include: {
      workspace: true,
    },
  });

  if (!membership) notFound();

  const { workspace } = membership;

  const meetings = await prisma.meeting.findMany({
    where: { workspaceId: workspace.id },
    orderBy: { createdAt: "desc" },
  });

  const totalMeetings = meetings.length;
  const completedMeetings = meetings.filter((m) => m.status === "COMPLETED");
  const transcribingMeetings = meetings.filter((m) => m.status === "TRANSCRIBING");
  const totalDurationSeconds = completedMeetings.reduce((acc, m) => acc + m.durationSeconds, 0);

  const stats = [
    {
      label: "Total Recordings",
      value: totalMeetings,
      icon: Video,
      description: "Meetings uploaded to this workspace",
    },
    {
      label: "Transcribed Time",
      value: formatDuration(totalDurationSeconds),
      icon: Clock,
      description: "Total audio processed by AI",
    },
    {
      label: "Active Jobs",
      value: transcribingMeetings.length,
      icon: RefreshCw,
      description: "Transcriptions currently processing",
    },
  ];

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <WorkspaceTopbar
        workspaceName={workspace.name}
        workspaceSlug={workspace.slug}
        pageTitle="Dashboard"
      />

      <InstallSuggestion />

      <main className="flex-1 p-4 w-full sm:p-6">
        <FadeIn direction="down" className="mb-5 flex items-center justify-between sm:mb-8">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              Welcome back{user.name ? `, ${user.name.split(" ")[0]}` : ""}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Analyze and transcribe meeting audio from your workspace:{" "}
              <span className="font-medium text-foreground">{workspace.name}</span>.
            </p>
          </div>
          <EditorsOnly>
            <Button asChild className="hidden sm:flex">
              <Link href={`/workspace/${slug}/upload`}>
                <Plus className="mr-2 size-4" /> Upload Recording
              </Link>
            </Button>
          </EditorsOnly>
        </FadeIn>

        <FadeIn delay={0.05} className="mb-6 sm:mb-8">
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            {stats.map(({ label, value, icon: Icon, description }) => (
              <div key={label} className="flex flex-col justify-between rounded-xl border border-border bg-card p-3 sm:p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</p>
                  <div className="hidden size-9 sm:flex items-center justify-center rounded-lg bg-primary/10">
                    <Icon className={cn("size-4 text-primary", label === "Active Jobs" && transcribingMeetings.length > 0 && "animate-spin")} />
                  </div>
                </div>
                <p className="mt-2 text-base font-bold tracking-tight text-foreground sm:mt-3 sm:text-3xl">{value}</p>
                <p className="mt-1 hidden text-xs sm:block text-muted-foreground">{description}</p>
              </div>
            ))}
          </div>
        </FadeIn>

        <FadeIn delay={0.1} className="mt-2">
          <MeetingsList
            initialMeetings={meetings.map((m) => ({
              id: m.id,
              title: m.title,
              description: m.description,
              audioUrl: m.audioUrl,
              durationSeconds: m.durationSeconds,
              status: m.status,
              numSpeakers: m.numSpeakers,
              date: (m.heldAt ?? m.createdAt).toISOString(),
            }))}
            workspaceSlug={slug}
          />
        </FadeIn>
      </main>
    </div>
  );
}

function cn(...classes: any[]) {
  return classes.filter(Boolean).join(" ");
}
