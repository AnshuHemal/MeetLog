"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileCheck2, Info, Loader2, LockOpen, Send } from "lucide-react";
import { toast } from "sonner";
import { LocalTime } from "@/components/shared/local-time";
import { Button } from "@/components/ui/button";
import { reopenMinutesAction } from "@/lib/minutes/actions";
import type { SentEmail } from "@/lib/minutes/email/types";
import type { MinutesRecord } from "@/lib/minutes/record";
import type { Minutes, MinutesVersionInfo } from "@/lib/minutes/types";
import { DownloadMenu } from "./download-menu";
import { MinutesFacts } from "./minutes-facts";
import { MinutesHeader } from "./minutes-header";
import type { MinutesMeeting } from "./minutes-page";
import { MinutesSections } from "./minutes-sections";
import { SendDialog } from "./send-dialog";
import { SentEmails } from "./sent-emails";
import { formatStamp, VersionsMenu } from "./versions-menu";

interface MinutesFinalProps {
  meeting: MinutesMeeting;
  minutes: Minutes;
  version: MinutesVersionInfo;
  record: MinutesRecord;
  /** Where this version went, the newest first. */
  emails: SentEmail[];
  canEdit: boolean;
}

/** A version that was marked as final. It can only be read, downloaded and, if it is the current one, sent or opened again. */
export function MinutesFinal({ meeting, minutes, version, record, emails, canEdit }: MinutesFinalProps) {
  const router = useRouter();
  const [isOpening, startTransition] = useTransition();
  const [isSending, setIsSending] = useState(false);
  const { number, finalizedAt, finalizedBy } = version;
  const isCurrent = minutes.isFinal && number === minutes.versions[0].number;
  const href = `${meeting.href}/mom`;
  const items = record.lines.map((line, index) => ({ ...line, id: `${number}-${index}`, isFromAi: false }));

  const reopen = () =>
    startTransition(async () => {
      const result = await reopenMinutesAction(meeting.id).catch(() => null);
      if (!result?.success) {
        toast.error(result?.error ?? "This did not work. Please check your connection and try again.");
        return;
      }
      toast.success(`You can change the MOM again. Version ${number} is kept.`);
      router.replace(href); // The address can still name this version
    });

  return (
    <div className="grid gap-4 p-4 sm:gap-6 sm:p-6">
      <MinutesHeader
        title={record.title}
        meetingHref={meeting.href}
        actions={
          <>
            {canEdit && isCurrent && (
              <Button variant="outline" size="sm" disabled={isOpening} onClick={reopen} className="h-10 md:h-9">
                {isOpening ? <Loader2 className="animate-spin" /> : <LockOpen />} Open again
              </Button>
            )}
            <VersionsMenu minutes={minutes} href={href} shown={number} />
            <DownloadMenu getRecord={() => record} version={version} />
            {canEdit && isCurrent && (
              <Button size="sm" onClick={() => setIsSending(true)} className="h-10 md:h-9">
                <Send /> Send by email
              </Button>
            )}
          </>
        }
      >
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-600/10 px-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <FileCheck2 className="size-3.5" /> Final, version {number}
          </span>
          <span>
            <LocalTime>{formatStamp(finalizedAt)}</LocalTime>
            {finalizedBy && `, ${finalizedBy}`}
          </span>
        </p>
      </MinutesHeader>

      {!isCurrent && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
          <Info className="size-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1 basis-52 text-foreground">
            {minutes.isFinal ? `This is an older version. Version ${minutes.versions[0].number} is the current one.` : "The MOM was opened again after this version."}
          </p>
          <Button variant="outline" size="sm" asChild className="h-10 md:h-8">
            <Link href={href}>Show the current MOM</Link>
          </Button>
        </div>
      )}

      <SentEmails emails={emails} />
      <MinutesFacts facts={record} />
      <MinutesSections items={items} editor={null} />
      {canEdit && isCurrent && <SendDialog isOpen={isSending} onOpenChange={setIsSending} meetingId={meeting.id} version={version} record={record} />}
    </div>
  );
}
