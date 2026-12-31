"use client";

import { Ban, MoreHorizontal, Pencil } from "lucide-react";
import { MeetingDeleteButton } from "@/components/meetings/delete-meeting-dialog";
import { useWorkspaceSafe } from "@/components/providers/workspace-provider";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface MeetingMenuProps {
  meeting: { id: string; title: string; status: string };
  workspaceSlug: string;
  onRename: () => void;
  onCancel: () => void;
  onDeleted: () => void;
  className?: string;
}

/** What can be done with one meeting of the list. Viewers can do nothing, so they see no menu. */
export function MeetingMenu({ meeting: { id, title, status }, workspaceSlug, onRename, onCancel, onDeleted, className }: MeetingMenuProps) {
  if (useWorkspaceSafe()?.currentUserRole === "VIEWER") return null;
  const isTranscribing = status === "TRANSCRIBING" || status === "UPLOADED";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Meeting actions" className={cn("size-9 shrink-0 text-muted-foreground hover:text-foreground", className)}>
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onSelect={onRename} className="cursor-pointer">
          <Pencil className="size-4" /> Rename
        </DropdownMenuItem>
        {isTranscribing && (
          <DropdownMenuItem onSelect={onCancel} className="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive">
            <Ban className="size-4" /> Cancel Job
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <MeetingDeleteButton
            meetingId={id}
            meetingTitle={title}
            workspaceSlug={workspaceSlug}
            variant="menu-item"
            className="w-full"
            onDeleted={onDeleted}
          />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
