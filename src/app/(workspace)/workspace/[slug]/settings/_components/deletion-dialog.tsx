"use client";

import { Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface DeletionDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  title: string;
  /** Everything that will happen, one sentence each. */
  consequences: string[];
  confirmLabel: string;
  /** Less alarming, for a step that does not delete anything yet. */
  isFirstStep?: boolean;
  canConfirm: boolean;
  /** Keeps the window open. */
  isBusy: boolean;
  isDeleting: boolean;
  error: string | null;
  onConfirm: () => void;
  children?: React.ReactNode;
}

/** Says what will be gone before anything is. */
export function DeletionDialog({ isOpen, onOpenChange, title, consequences, confirmLabel, isFirstStep, canConfirm, isBusy, isDeleting, error, onConfirm, children }: DeletionDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !isBusy && onOpenChange(open)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:max-w-md sm:p-6">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (canConfirm && !isBusy) onConfirm();
          }}
          className="min-w-0 space-y-5"
        >
          <DialogHeader>
            <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive max-sm:mx-auto">
              <TriangleAlert className="size-5" />
            </div>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>This cannot be undone.</DialogDescription>
          </DialogHeader>

          <ul className="list-disc space-y-2 rounded-xl border border-border bg-muted/40 py-3 pl-8 pr-4 text-sm leading-6 text-foreground wrap-anywhere marker:text-muted-foreground">
            {consequences.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>

          {children}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {isDeleting && <p role="status" className="text-sm text-muted-foreground">Deleting. This can take a minute, so please keep this page open.</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isBusy} className="h-10 md:h-9">Cancel</Button>
            <Button type="submit" variant={isFirstStep ? "default" : "destructive"} disabled={!canConfirm || isBusy} className="h-10 md:h-9">
              {(isDeleting || (isBusy && isFirstStep)) && <Loader2 className="animate-spin" />} {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
