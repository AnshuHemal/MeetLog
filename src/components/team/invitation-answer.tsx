"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { acceptInvitationAction, declineInvitationAction } from "@/lib/team/actions";
import { cn } from "@/lib/utils";

interface InvitationAnswerProps {
  token: string;
  workspaceName: string;
  /** The page to open when the person says no. Without it, they stay where they are. */
  declinedPath?: string;
  className?: string;
}

/** Yes or no to an invitation. */
export function InvitationAnswer({ token, workspaceName, declinedPath, className }: InvitationAnswerProps) {
  const router = useRouter();
  const [answer, setAnswer] = useState<"yes" | "no" | null>(null);

  async function join() {
    setAnswer("yes");
    const result = await acceptInvitationAction(token).catch(() => null);
    if (result?.success) return router.push(result.path); // The button stays busy until the page is there
    setAnswer(null);
    toast.error(result?.error ?? "This did not work. Please check your connection and try again.");
    router.refresh();
  }

  async function decline() {
    setAnswer("no");
    const result = await declineInvitationAction(token).catch(() => null);
    if (result?.success && declinedPath) return router.push(declinedPath);
    setAnswer(null);
    if (!result?.success) toast.error(result?.error ?? "This did not work. Please check your connection and try again.");
  }

  return (
    <div className={cn("flex gap-2", className)}>
      <Button type="button" onClick={join} disabled={answer !== null} aria-label={`Join ${workspaceName}`} className="h-11 flex-1 md:h-9">
        {answer === "yes" && <Loader2 className="animate-spin" />} Join
      </Button>
      <Button type="button" variant="outline" onClick={decline} disabled={answer !== null} aria-label={`Decline the invitation to ${workspaceName}`} className="h-11 flex-1 md:h-9">
        {answer === "no" && <Loader2 className="animate-spin" />} Decline
      </Button>
    </div>
  );
}
