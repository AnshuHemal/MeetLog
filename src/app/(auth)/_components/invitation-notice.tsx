import { MailOpen } from "lucide-react";
import { FadeIn } from "@/components/motion/fade-in";
import type { ReceivedInvitation } from "@/lib/team/types";

/** Says why somebody who followed an invitation is asked to sign in, and with which address. */
export function InvitationNotice({ invitation: { workspaceName, email } }: { invitation: ReceivedInvitation }) {
  return (
    <FadeIn delay={0.08} className="mb-6 flex gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm leading-6">
      <MailOpen className="mt-0.5 size-5 shrink-0 text-primary" />
      <p className="min-w-0 text-muted-foreground wrap-anywhere">
        To join <strong className="font-semibold text-foreground">{workspaceName}</strong>, please use <strong className="font-semibold text-foreground">{email}</strong>.
      </p>
    </FadeIn>
  );
}
