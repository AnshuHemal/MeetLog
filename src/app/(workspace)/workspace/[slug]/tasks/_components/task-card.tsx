"use client";

import Link from "next/link";
import { useDraggable } from "@dnd-kit/core";
import { ArrowLeft, ArrowRight, FileAudio, Flag, Pencil } from "lucide-react";
import { DueDate } from "@/components/tasks/due-date";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Task, TaskDetails } from "@/lib/tasks/types";
import { cn, getInitials } from "@/lib/utils";

const PRIORITIES = {
  HIGH: { label: "High", className: "border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400" },
  MEDIUM: { label: "Medium", className: "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  LOW: { label: "Low", className: "border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400" },
} as const;

const NEXT_STATUS = { PENDING: "IN_PROGRESS", IN_PROGRESS: "COMPLETED", COMPLETED: null } as const;
const PREVIOUS_STATUS = { PENDING: null, IN_PROGRESS: "PENDING", COMPLETED: "IN_PROGRESS" } as const;

interface TaskCardProps {
  task: Task;
  meetingTitle: string;
  workspaceSlug: string;
  canEdit: boolean;
  onEdit: () => void;
  onChange: (changes: Partial<TaskDetails>) => void;
  /** The copy that follows the pointer while a card is dragged. */
  isOverlay?: boolean;
}

/** One task on the board. A click opens it; on touch screens, a short hold starts dragging. */
export function TaskCard({ task, meetingTitle, workspaceSlug, canEdit, onEdit, onChange, isOverlay = false }: TaskCardProps) {
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: task.id, disabled: !canEdit || isOverlay });
  const priority = PRIORITIES[task.priority];
  const previous = PREVIOUS_STATUS[task.status];
  const next = NEXT_STATUS[task.status];

  return (
    <article
      ref={setNodeRef}
      {...listeners}
      onClick={canEdit ? onEdit : undefined}
      className={cn(
        "group select-none space-y-3 rounded-xl border border-border bg-card p-4 shadow-3xs transition-colors",
        canEdit && "cursor-pointer hover:border-primary/40",
        isDragging && "border-dashed border-primary opacity-30",
        isOverlay && "scale-105 cursor-grabbing border-primary shadow-2xl ring-2 ring-primary/20",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`/workspace/${workspaceSlug}/meetings/${task.meetingId}`}
          onClick={(event) => event.stopPropagation()}
          className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          <FileAudio className="size-3 shrink-0 text-primary" />
          <span className="truncate">{meetingTitle}</span>
        </Link>

        <div onClick={(event) => event.stopPropagation()} className="shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild disabled={!canEdit}>
              <button
                type="button"
                aria-label={`Priority: ${priority.label}`}
                className={cn("flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold pointer-coarse:py-2", priority.className)}
              >
                <Flag className="size-2.5" />
                {priority.label}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-32">
              {(["HIGH", "MEDIUM", "LOW"] as const).map((value) => (
                <DropdownMenuItem key={value} onSelect={() => onChange({ priority: value })} className="cursor-pointer">
                  {PRIORITIES[value].label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <p className={cn("text-sm font-medium leading-6 wrap-anywhere", task.status === "COMPLETED" ? "text-muted-foreground" : "text-foreground")}>
        {task.taskDescription}
      </p>

      <div className="flex min-h-9 items-center justify-between gap-2 border-t border-border/60 pt-2.5 lg:min-h-0">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
          {task.assigneeName ? (
            <span className="flex min-w-0 max-w-full items-center gap-1.5 text-xs font-medium text-foreground">
              <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-[9px] font-bold text-primary">
                {getInitials(task.assigneeName)}
              </span>
              <span className="truncate">{task.assigneeName}</span>
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">Nobody yet</span>
          )}
          <DueDate task={task} />
        </div>

        {canEdit && (
          <div onClick={(event) => event.stopPropagation()} className="flex shrink-0 items-center">
            {previous && (
              <CardButton label="Move left" onClick={() => onChange({ status: previous })}>
                <ArrowLeft className="size-3.5" />
              </CardButton>
            )}
            <CardButton label={`Edit task: ${task.taskDescription}`} title="Edit task" onClick={onEdit}>
              <Pencil className="size-3.5" />
            </CardButton>
            {next && (
              <CardButton label="Move right" onClick={() => onChange({ status: next })}>
                <ArrowRight className="size-3.5" />
              </CardButton>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function CardButton({ label, title = label, onClick, children }: { label: string; title?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon" aria-label={label} title={title} onClick={onClick} className="size-9 text-muted-foreground hover:text-foreground lg:size-7">
      {children}
    </Button>
  );
}
