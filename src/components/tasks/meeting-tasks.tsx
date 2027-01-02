"use client";

import { useState } from "react";
import { Pencil, Plus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { useWorkspaceSafe } from "@/components/providers/workspace-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useCanEdit } from "@/hooks/use-can-edit";
import { updateTaskAction } from "@/lib/tasks/actions";
import type { Task } from "@/lib/tasks/types";
import { cn } from "@/lib/utils";
import { deleteTaskWithUndo } from "./delete-task";
import { DueDate } from "./due-date";
import { TaskDialog } from "./task-dialog";

interface MeetingTasksProps {
  meetingId: string;
  tasks: Task[];
  onChange: (update: (tasks: Task[]) => Task[]) => void;
  /** Who was there, to choose from. */
  attendeeNames: string[];
  isReadOnly: boolean;
  emptyMessage: string;
}

/** The "Actions" tab of a meeting. */
export function MeetingTasks({ meetingId, tasks, onChange, attendeeNames, isReadOnly, emptyMessage }: MeetingTasksProps) {
  const canEdit = useCanEdit() && !isReadOnly;
  const members = useWorkspaceSafe()?.members ?? [];
  // Stays set while the window closes, so that its text does not change in front of the reader
  const [openTask, setOpenTask] = useState<Task | undefined>();
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const assignees = tasks.flatMap(({ assigneeName }) => assigneeName ?? []);
  const people = [...new Set([...attendeeNames, ...assignees, ...members.map(({ name }) => name)])];
  const doneCount = tasks.filter(({ status }) => status === "COMPLETED").length;

  function show(task?: Task) {
    setOpenTask(task);
    setIsDialogOpen(true);
  }

  const put = (task: Task, oldId = task.id) =>
    onChange((current) => (current.some(({ id }) => id === oldId) ? current.map((other) => (other.id === oldId ? task : other)) : [...current, task]));

  async function toggle(task: Task) {
    const status = task.status === "COMPLETED" ? "PENDING" : "COMPLETED";
    put({ ...task, status });
    const result = await updateTaskAction(task.id, { status }).catch(() => null);
    if (result?.success) return;
    put(task);
    toast.error(result?.error ?? "This could not be saved. Please check your connection and try again.");
  }

  return (
    <>
      <div className="mb-4 flex min-h-9 items-center justify-between gap-3 border-b border-border pb-3">
        <h3 className="text-base font-bold text-foreground">Tasks</h3>
        <div className="flex items-center gap-3">
          {tasks.length > 0 && <span className="text-xs text-muted-foreground">{doneCount} of {tasks.length} done</span>}
          {canEdit && (
            <Button variant="outline" size="sm" onClick={() => show()}>
              <Plus /> Add
            </Button>
          )}
        </div>
      </div>

      {tasks.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        <ul className="space-y-3">
          {tasks.map((task) => {
            const isDone = task.status === "COMPLETED";
            return (
              <li key={task.id} className="flex items-start gap-1 rounded-lg border border-border bg-card p-1 shadow-xs">
                {/* The label makes the target large enough for a finger */}
                <label className={cn("flex size-10 shrink-0 items-center justify-center", canEdit && "cursor-pointer")}>
                  <Checkbox checked={isDone} disabled={!canEdit} onCheckedChange={() => toggle(task)} aria-label={`Done: ${task.taskDescription}`} />
                </label>
                <div className="min-w-0 flex-1 py-2">
                  <p className={cn("text-sm leading-6 wrap-anywhere", isDone ? "text-muted-foreground line-through" : "text-foreground")}>{task.taskDescription}</p>
                  {(task.assigneeName || task.dueDate || task.dueText) && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {task.assigneeName && (
                        <span title={task.isForMember ? "Member of this workspace" : undefined} className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-muted/50 px-1.5 py-0.5 text-xs font-medium text-foreground">
                          {task.isForMember && <UserRound aria-label="Member:" className="size-3 shrink-0 text-primary" />}
                          <span className="truncate">{task.assigneeName}</span>
                        </span>
                      )}
                      <DueDate task={task} />
                    </p>
                  )}
                </div>
                {canEdit && (
                  <Button variant="ghost" size="icon" aria-label={`Edit task: ${task.taskDescription}`} title="Edit task" onClick={() => show(task)} className="size-10 shrink-0 text-muted-foreground hover:text-foreground">
                    <Pencil className="size-3.5" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <TaskDialog
        isOpen={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        task={openTask}
        meetingId={meetingId}
        people={people}
        memberNames={members.map(({ name }) => name)}
        onSaved={(task) => put(task)}
        onDelete={(task) =>
          deleteTaskWithUndo(task, {
            onRemoved: () => onChange((current) => current.filter(({ id }) => id !== task.id)),
            onRestored: (restored) => put(restored),
          })
        }
      />
    </>
  );
}
