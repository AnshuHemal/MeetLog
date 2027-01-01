"use client";

import { CalendarClock } from "lucide-react";
import { useToday } from "@/hooks/use-today";
import { formatDay } from "@/lib/due-date";
import type { TaskDetails } from "@/lib/tasks/types";
import { cn } from "@/lib/utils";

const isOverdue = ({ dueDate, status }: Pick<TaskDetails, "dueDate" | "status">, today: string | null) =>
  today !== null && dueDate !== null && dueDate < today && status !== "COMPLETED";

/** When a task is due. Red once that day has passed, unless the task is done. */
export function DueDate({ task, className }: { task: Pick<TaskDetails, "dueDate" | "dueText" | "status">; className?: string }) {
  const today = useToday();
  if (!task.dueDate && !task.dueText) return null;

  const isLate = isOverdue(task, today);
  const isToday = task.dueDate === today && task.status !== "COMPLETED";
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium",
        isLate && "border-destructive/25 bg-destructive/10 text-red-700 dark:text-red-400",
        isToday && "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
        !isLate && !isToday && "border-border bg-muted/50 text-muted-foreground",
        className,
      )}
    >
      <CalendarClock className="size-3 shrink-0" />
      {isLate && <span className="sr-only">Overdue: </span>}
      <span className="min-w-0 truncate">{[task.dueDate && (today ? formatDay(task.dueDate, today) : "\u00A0"), task.dueText].filter(Boolean).join(", ")}</span>
    </span>
  );
}
