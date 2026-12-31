"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { findWorkspaceNameProblem, MAX_WORKSPACE_NAME_LENGTH } from "@/lib/workspace-name";
import { renameWorkspaceAction } from "../actions";
import { FieldGrid, ReadOnlyField, SettingsForm } from "./settings-section";

interface WorkspaceFormProps {
  slug: string;
  name: string;
  /** For owners and admins. */
  canRename: boolean;
}

export function WorkspaceForm({ slug, name: currentName, canRename }: WorkspaceFormProps) {
  const [name, setName] = useState(currentName);
  const [isSaving, setIsSaving] = useState(false);
  const newName = name.trim();

  async function save() {
    setIsSaving(true);
    const result = await renameWorkspaceAction(slug, newName).catch(() => null);
    setIsSaving(false);
    if (!result?.success) return toast.error(result?.error ?? "The name could not be saved. Please check your connection and try again.");
    setName(newName);
    toast.success("The workspace has a new name");
  }

  if (!canRename) {
    return (
      <div className="space-y-1 p-5 sm:p-6">
        <p className="text-sm font-medium text-foreground wrap-anywhere">{currentName}</p>
        <p className="text-sm text-muted-foreground">Only owners and admins can change the name.</p>
      </div>
    );
  }

  return (
    <SettingsForm
      canSave={newName !== currentName && findWorkspaceNameProblem(newName) === null}
      isSaving={isSaving}
      onSave={save}
      hint="The address stays the same, so links to your meetings keep working."
    >
      <FieldGrid>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="workspace-name">Workspace name</Label>
          <Input
            id="workspace-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={MAX_WORKSPACE_NAME_LENGTH}
            enterKeyHint="done"
            autoComplete="off"
            className="h-11 text-base md:h-9 md:text-sm"
          />
        </div>
        <ReadOnlyField label="Address" value={`/workspace/${slug}`} />
      </FieldGrid>
    </SettingsForm>
  );
}
