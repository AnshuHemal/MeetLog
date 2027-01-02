import { MailOpen } from "lucide-react";
import { FadeIn } from "@/components/motion/fade-in";
import { getRole } from "@/lib/team/roles";
import type { ReceivedInvitation } from "@/lib/team/types";
import { InvitationAnswer } from "./invitation-answer";

/** For people who sign in without using the link from the email. Nothing when there is no invitation. */
export function ReceivedInvitations({ invitations }: { invitations: ReceivedInvitation[] }) {
  if (invitations.length === 0) return null;

  return (
    <FadeIn className="@container/invitations">
      <ul aria-label="Invitations" className="space-y-3">
        {invitations.map(({ token, workspaceName, inviterName, role }) => (
          <li key={token} className="flex flex-col gap-4 rounded-2xl border border-primary/25 bg-card p-5 shadow-xs @2xl/invitations:flex-row @2xl/invitations:items-center">
            <div className="flex min-w-0 flex-1 items-start gap-3.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <MailOpen className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-6 text-foreground wrap-anywhere">{inviterName} invited you to {workspaceName}</p>
                <p className="text-sm leading-6 text-muted-foreground">{getRole(role).label}: {getRole(role).about.toLowerCase()}.</p>
              </div>
            </div>
            <InvitationAnswer token={token} workspaceName={workspaceName} className="@2xl/invitations:w-56" />
          </li>
        ))}
      </ul>
    </FadeIn>
  );
}
