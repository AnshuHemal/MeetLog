"use client";

import { MailCheck } from "lucide-react";
import { LocalTime } from "@/components/shared/local-time";
import type { Recipient, SentEmail } from "@/lib/minutes/email/types";
import { formatStamp } from "./versions-menu";

const describe = ({ name, email }: Recipient) => (name ? `${name} (${email})` : email);

/** Who got this version, and when. */
export function SentEmails({ emails }: { emails: SentEmail[] }) {
  if (emails.length === 0) return null;

  return (
    <section aria-label="Sent by email" className="rounded-2xl border border-border bg-card p-5 sm:px-6">
      <ul className="grid gap-3">
        {emails.map(({ id, sentAt, sentBy, recipients }) => (
          <li key={id} className="flex gap-3 text-sm leading-6">
            <MailCheck className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="min-w-0">
              <p className="text-foreground wrap-anywhere">Sent to {recipients.map(describe).join(", ")}</p>
              <p className="text-xs text-muted-foreground">
                <LocalTime>{formatStamp(sentAt)}</LocalTime>
                {sentBy && `, ${sentBy}`}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
