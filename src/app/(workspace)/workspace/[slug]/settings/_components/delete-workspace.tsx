"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pluralize } from "@/lib/utils";
import { DeletionDialog } from "./deletion-dialog";
import { requestDeletion } from "./request-deletion";
import { DangerRow } from "./settings-section";

interface DeleteWorkspaceProps {
  slug: string;
  name: string;
  meetings: number;
  /** People in the workspace besides the reader. */
  otherPeople: number;
}

export function DeleteWorkspace({ slug, name, meetings, otherPeople }: DeleteWorkspaceProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [typedName, setTypedName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleDelete() {
    setIsDeleting(true);
    setError(null);
    const problem = await requestDeletion(`/api/workspaces/${slug}`, { name });
    if (!problem) return window.location.assign("/launch"); // Opens another workspace, or helps to create one
    setIsDeleting(false);
    setError(problem);
  }

  return (
    <>
      <DangerRow
        title={`Delete the workspace “${name}”`}
        description="With all its meetings, recordings and tasks. Your account stays."
        buttonLabel="Delete workspace"
        onClick={() => {
          setTypedName("");
          setError(null);
          setIsOpen(true);
        }}
      />
      <DeletionDialog
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        title="Delete this workspace?"
        consequences={[
          meetings > 0
            ? `${pluralize(meetings, "meeting")} with recordings, transcripts, summaries and tasks will be deleted.`
            : "There are no meetings in it.",
          "Questions to the AI, vocabulary and integrations will be deleted too. Shared links stop working.",
          ...(otherPeople > 0 ? [`${pluralize(otherPeople, "other person", "other people")} will lose access.`] : []),
        ]}
        confirmLabel="Delete workspace"
        canConfirm={typedName.trim() === name}
        isBusy={isDeleting}
        isDeleting={isDeleting}
        error={error}
        onConfirm={handleDelete}
      >
        <div className="space-y-2">
          <Label htmlFor="typed-name" className="block leading-6 wrap-anywhere">
            Type <strong className="select-text">{name}</strong> to confirm
          </Label>
          <Input
            id="typed-name"
            value={typedName}
            onChange={(event) => setTypedName(event.target.value)}
            disabled={isDeleting}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="done"
            className="h-11 text-base md:h-9 md:text-sm"
          />
        </div>
      </DeletionDialog>
    </>
  );
}
