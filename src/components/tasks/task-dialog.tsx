"use client";

import { useId, useState } from "react";
import { Loader2, Trash2, UserRound, X } from "lucide-react";
import { Segments } from "@/components/shared/segments";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToday } from "@/hooks/use-today";
import { addDays, getNextMonday } from "@/lib/due-date";
import { cn } from "@/lib/utils";
import { createTaskAction, updateTaskAction } from "@/lib/tasks/actions";
import { MAX_ASSIGNEE_LENGTH, MAX_DUE_TEXT_LENGTH, MAX_TASK_LENGTH, NEW_TASK, type Task, type TaskDetails } from "@/lib/tasks/types";

const PRIORITIES = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
] as const;

const STATUSES = [
  { value: "PENDING", label: "To do" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "COMPLETED", label: "Done" },
] as const;

const MAX_SUGGESTIONS = 6;

interface TaskDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** The task to change. Without it, a new one is written. */
  task?: Task;
  /** The meeting a new task belongs to. */
  meetingId: string;
  /** Names to choose from, the most useful first. */
  people: string[];
  /** Who of them has an account in the workspace. */
  memberNames: string[];
  onSaved: (task: Task) => void;
  onDelete: (task: Task) => void;
}

/** One window to write a new task and to change an old one. */
export function TaskDialog({ isOpen, onOpenChange, ...form }: TaskDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          // Whoever opens a task wants to read it first. The keyboard of a phone would cover half of it.
          if (!form.task || !(event.currentTarget instanceof HTMLElement)) return;
          event.preventDefault();
          event.currentTarget.focus();
        }}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:max-w-md sm:p-6"
      >
        <DialogHeader>
          <DialogTitle>{form.task ? "Edit task" : "New task"}</DialogTitle>
          <DialogDescription className="sr-only">Text, person, due date and priority of the task</DialogDescription>
        </DialogHeader>
        {/* Only there while it is open, so it always starts with the current task */}
        <TaskForm {...form} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function TaskForm({ task, meetingId, people, memberNames, onSaved, onDelete, onClose }: Omit<TaskDialogProps, "isOpen" | "onOpenChange"> & { onClose: () => void }) {
  const [details, setDetails] = useState<TaskDetails>(task ?? NEW_TASK);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const id = useId();
  const change = (changes: Partial<TaskDetails>) => setDetails((current) => ({ ...current, ...changes }));
  const canSave = details.taskDescription.trim() !== "" && !isSaving;

  async function save() {
    if (!canSave) return;
    setIsSaving(true);
    setError(null);
    const { taskDescription, assigneeName, dueDate, dueText, priority, status } = details;
    const values = { taskDescription, assigneeName, dueDate, dueText, priority, status };
    const result = await (task ? updateTaskAction(task.id, values) : createTaskAction(meetingId, values)).catch(() => null);
    setIsSaving(false);
    if (!result?.success) return setError(result?.error ?? "The task could not be saved. Please check your connection and try again.");
    onSaved(result.task);
    onClose();
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      className="min-w-0 space-y-5"
    >
      <Field label="What has to be done?" htmlFor={`${id}-text`}>
        <Textarea
          id={`${id}-text`}
          autoFocus={!task}
          value={details.taskDescription}
          onChange={(event) => change({ taskDescription: event.target.value })}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void save();
          }}
          maxLength={MAX_TASK_LENGTH}
          rows={2}
          className="max-h-48 text-base md:text-sm"
        />
      </Field>

      <PersonField id={`${id}-person`} value={details.assigneeName ?? ""} people={people} memberNames={memberNames} onChange={(assigneeName) => change({ assigneeName })} />
      <DueDateField id={`${id}-due`} value={details.dueDate} onChange={(dueDate) => change({ dueDate })} />
      <Field label="Due, in words (optional)" htmlFor={`${id}-due-text`}>
        <Input id={`${id}-due-text`} value={details.dueText ?? ""} onChange={(event) => change({ dueText: event.target.value || null })} maxLength={MAX_DUE_TEXT_LENGTH} autoComplete="off" placeholder="Such as Before the launch" className="h-11 text-base md:h-9 md:text-sm" />
      </Field>

      <Field label="Priority">
        <Segments label="Priority" options={PRIORITIES} value={details.priority} onChange={(priority) => change({ priority })} size="sm" />
      </Field>
      {task && (
        <Field label="Status">
          <Segments label="Status" options={STATUSES} value={details.status} onChange={(status) => change({ status })} size="sm" />
        </Field>
      )}

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <div className="flex items-center gap-2 pt-1">
        {task && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onClose();
              onDelete(task);
            }}
            className="-ml-2 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 /> Delete
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose} className="ml-auto">Cancel</Button>
        <Button type="submit" disabled={!canSave}>
          {isSaving && <Loader2 className="animate-spin" />} {task ? "Save" : "Add task"}
        </Button>
      </div>
    </form>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-2">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="block text-sm font-medium text-foreground">{label}</label>
      ) : (
        <p aria-hidden className="text-sm font-medium text-foreground">{label}</p>
      )}
      {children}
    </div>
  );
}

const CHIP_CLASS =
  "min-h-9 max-w-full truncate rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 md:min-h-7";

/** Free text, because most people of a meeting have no account. Known names are one tap away. */
function PersonField({ id, value, people, memberNames, onChange }: { id: string; value: string; people: string[]; memberNames: string[]; onChange: (name: string | null) => void }) {
  const typed = value.trim().toLowerCase();
  const isKnown = people.some((name) => name.toLowerCase() === typed);
  const isMember = (name: string) => memberNames.some((member) => member.trim().toLowerCase() === name.trim().toLowerCase());
  const suggestions = isKnown ? [] : people.filter((name) => name.toLowerCase().includes(typed)).slice(0, MAX_SUGGESTIONS);

  return (
    <Field label="Who does it?" htmlFor={id}>
      <div className="relative">
        <Input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value || null)}
          maxLength={MAX_ASSIGNEE_LENGTH}
          autoComplete="off"
          placeholder="Nobody yet"
          className="h-11 pr-10 text-base md:h-9 md:text-sm"
        />
        {value && <ClearButton label="Remove the person" onClick={() => onChange(null)} />}
      </div>
      {value && isMember(value) && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><UserRound aria-hidden className="size-3.5 text-primary" /> Member of this workspace</p>
      )}
      {suggestions.length > 0 && (
        <div role="group" aria-label="Suggested people" className="flex flex-wrap gap-1.5">
          {suggestions.map((name) => (
            <button key={name} type="button" onClick={() => onChange(name)} title={isMember(name) ? "Member of this workspace" : undefined} className={cn(CHIP_CLASS, "inline-flex items-center gap-1")}>
              {isMember(name) && <UserRound aria-hidden className="size-3 shrink-0 text-primary" />}
              <span className="truncate">{name}</span>
            </button>
          ))}
        </div>
      )}
    </Field>
  );
}

function DueDateField({ id, value, onChange }: { id: string; value: string | null; onChange: (day: string | null) => void }) {
  const today = useToday();
  const shortcuts = today
    ? [
        { label: "Today", day: today },
        { label: "Tomorrow", day: addDays(today, 1) },
        { label: "Next Monday", day: getNextMonday(today) },
      ]
    : [];

  return (
    <Field label="Due date" htmlFor={id}>
      <div className="relative">
        <Input
          id={id}
          type="date"
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value || null)}
          className="block h-11 pr-10 text-base md:h-9 md:text-sm dark:scheme-dark"
        />
        {value && <ClearButton label="Remove the due date" onClick={() => onChange(null)} />}
      </div>
      {!value && (
        <div role="group" aria-label="Suggested dates" className="flex flex-wrap gap-1.5">
          {shortcuts.map(({ label, day }) => (
            <button key={label} type="button" onClick={() => onChange(day)} className={CHIP_CLASS}>{label}</button>
          ))}
        </div>
      )}
    </Field>
  );
}

function ClearButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="icon" aria-label={label} onClick={onClick} className="absolute inset-y-0 right-0.5 my-auto size-8 text-muted-foreground">
      <X className="size-4" />
    </Button>
  );
}
