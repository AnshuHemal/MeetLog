"use client";

import { useState, useTransition } from "react";
import { FileCheck2, Loader2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { finalizeMinutesAction } from "@/lib/minutes/actions";

interface FinalizeButtonProps {
  meetingId: string;
  /** What has not been filled in, such as "2 points without an owner". */
  missing: string[];
  isDisabled: boolean;
}

/** Locks the MOM as it is now. Asks first, and names what is still missing. */
export function FinalizeButton({ meetingId, missing, isDisabled }: FinalizeButtonProps) {
  const [isAsking, setIsAsking] = useState(false);
  const [isSaving, startTransition] = useTransition();

  const finalize = () =>
    startTransition(async () => {
      const result = await finalizeMinutesAction(meetingId, Intl.DateTimeFormat().resolvedOptions().timeZone).catch(() => null);
      if (result?.success) toast.success("The MOM is final. You can send or download it now.");
      else toast.error(result?.error ?? "This could not be saved. Please check your connection and try again.");
    });

  return (
    <>
      <Button size="sm" disabled={isDisabled || isSaving} onClick={() => setIsAsking(true)} className="h-10 md:h-9">
        {isSaving ? <Loader2 className="animate-spin" /> : <FileCheck2 />} Mark as final
      </Button>
      <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark this MOM as final?</AlertDialogTitle>
            <AlertDialogDescription>
              Nobody can change it anymore until somebody opens it again. The tasks under Actions can still be changed and ticked off, but this MOM stays as it is.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {missing.length > 0 && (
            <div className="flex gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              <p>Still missing: {missing.join(", ")}.</p>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={finalize}>Mark as final</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
