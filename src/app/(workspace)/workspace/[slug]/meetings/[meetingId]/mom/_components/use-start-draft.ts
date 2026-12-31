import { useTransition } from "react";
import { toast } from "sonner";
import { startDraftAction } from "@/lib/minutes/actions";

/** Starts a draft and tells about problems. The page then shows by itself that it is being written. */
export function useStartDraft(meetingId: string): [isStarting: boolean, start: () => void] {
  const [isStarting, startTransition] = useTransition();
  const start = () =>
    startTransition(async () => {
      const result = await startDraftAction(meetingId, Intl.DateTimeFormat().resolvedOptions().timeZone).catch(() => null);
      if (!result?.success) toast.error(result?.error ?? "This did not work. Please check your connection and try again.");
    });
  return [isStarting, start];
}
