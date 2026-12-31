"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { getInitials } from "@/lib/utils";
import { FieldGrid, ReadOnlyField, SettingsForm } from "./settings-section";

const MAX_NAME_LENGTH = 80;

export function ProfileForm({ user }: { user: { name: string; email: string; image?: string | null } }) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [savedName, setSavedName] = useState(user.name);
  const [isSaving, setIsSaving] = useState(false);
  const newName = name.trim();

  async function save() {
    setIsSaving(true);
    const result = await authClient.updateUser({ name: newName }).catch(() => null);
    setIsSaving(false);
    if (!result || result.error) return toast.error("Your name could not be saved. Please check your connection and try again.");
    setName(newName);
    setSavedName(newName);
    toast.success("Your name is saved");
    router.refresh();
  }

  return (
    <SettingsForm canSave={newName !== "" && newName !== savedName} isSaving={isSaving} onSave={save} hint="Everyone in your workspaces sees your name.">
      <FieldGrid>
        <div className="flex min-w-0 items-end gap-4">
          <Avatar className="size-14 shrink-0">
            <AvatarImage src={user.image ?? undefined} alt="" />
            <AvatarFallback className="text-base font-semibold">{getInitials(newName || user.email)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 space-y-2">
            <Label htmlFor="profile-name">Name</Label>
            <Input
              id="profile-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={MAX_NAME_LENGTH}
              autoComplete="name"
              enterKeyHint="done"
              className="h-11 text-base md:h-9 md:text-sm"
            />
          </div>
        </div>
        <div className="flex min-w-0 flex-col justify-end">
          <ReadOnlyField label="Email" value={user.email} />
        </div>
      </FieldGrid>
    </SettingsForm>
  );
}
