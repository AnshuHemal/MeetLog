"use client";

import { useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { renameMeetingAction } from "@/app/(workspace)/workspace/[slug]/meetings/actions";
import { useWorkspaceSafe } from "@/components/providers/workspace-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { MAX_MEETING_TITLE_LENGTH } from "@/lib/meeting-title";

interface RenameMeetingDialogProps {
  meetingId: string;
  title: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onRenamed?: (title: string) => void;
}

export function RenameMeetingDialog({ isOpen, onOpenChange, ...form }: RenameMeetingDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Rename meeting</DialogTitle>
          <DialogDescription>Everyone in the workspace sees the new title.</DialogDescription>
        </DialogHeader>
        {/* Only there while it is open, so it always starts with the current title */}
        <RenameForm {...form} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function RenameForm({ meetingId, title, onRenamed, onClose }: Omit<RenameMeetingDialogProps, "isOpen" | "onOpenChange"> & { onClose: () => void }) {
  const [text, setText] = useState(title);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const newTitle = text.trim();

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!newTitle || isSaving) return;
    if (newTitle === title) return onClose();

    setIsSaving(true);
    setError(null);
    const result = await renameMeetingAction(meetingId, newTitle).catch(() => null);
    setIsSaving(false);
    if (!result?.success) return setError(result?.error ?? "The title could not be saved. Please check your connection and try again.");
    onRenamed?.(result.title);
    onClose();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Input
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
          onFocus={(event) => event.target.select()}
          maxLength={MAX_MEETING_TITLE_LENGTH}
          enterKeyHint="done"
          aria-label="Title"
          aria-invalid={error !== null}
          className="h-11 text-base md:text-sm"
        />
        {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={!newTitle || isSaving}>
          {isSaving && <Loader2 className="animate-spin" />} Save
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The pencil next to the title of an open meeting. Viewers cannot rename, so they do not see it. */
export function RenameMeetingButton({ meetingId, title, className }: { meetingId: string; title: string; className?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  if (useWorkspaceSafe()?.currentUserRole === "VIEWER") return null;

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Rename meeting"
        title="Rename meeting"
        onClick={() => setIsOpen(true)}
        className={cn("size-7 shrink-0 text-muted-foreground hover:text-foreground", className)}
      >
        <Pencil className="size-3.5" />
      </Button>
      <RenameMeetingDialog meetingId={meetingId} title={title} isOpen={isOpen} onOpenChange={setIsOpen} />
    </>
  );
}
