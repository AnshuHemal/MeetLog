"use client";

import { useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { CalendarClock, CheckCircle2, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { useWorkspaceSafe } from "@/components/providers/workspace-provider";
import { deleteTaskWithUndo } from "@/components/tasks/delete-task";
import { isOverdue } from "@/components/tasks/due-date";
import { TaskDialog } from "@/components/tasks/task-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useCanEdit } from "@/hooks/use-can-edit";
import { useToday } from "@/hooks/use-today";
import { updateTaskAction } from "@/lib/tasks/actions";
import type { Task, TaskDetails } from "@/lib/tasks/types";
import { cn } from "@/lib/utils";
import { TaskCard } from "./task-card";

const COLUMNS = [
  { status: "PENDING", title: "To do", color: "text-blue-600 dark:text-blue-400", header: "border-blue-500/20 bg-blue-500/10" },
  { status: "IN_PROGRESS", title: "In progress", color: "text-amber-700 dark:text-amber-400", header: "border-amber-500/20 bg-amber-500/10" },
  { status: "COMPLETED", title: "Done", color: "text-emerald-700 dark:text-emerald-400", header: "border-emerald-500/20 bg-emerald-500/10" },
] as const;

const EVERYONE = "";

interface TasksKanbanClientProps {
  workspaceSlug: string;
  initialTasks: Task[];
  meetings: { id: string; title: string }[];
}

/** What is due first comes first, then the newest. */
const byDueDate = (a: Task, b: Task) =>
  (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || b.createdAt.localeCompare(a.createdAt);

export function TasksKanbanClient({ workspaceSlug, initialTasks, meetings }: TasksKanbanClientProps) {
  const [tasks, setTasks] = useState(initialTasks);
  const [query, setQuery] = useState("");
  const [person, setPerson] = useState(EVERYONE);
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  // Stays set while the window closes, so that its text does not change in front of the reader
  const [openTask, setOpenTask] = useState<Task | undefined>();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const canEdit = useCanEdit();
  const today = useToday();
  const members = useWorkspaceSafe()?.members;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // A short hold, so that swiping still scrolls the board
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );

  const titles = useMemo(() => new Map(meetings.map(({ id, title }) => [id, title])), [meetings]);
  const assignees = useMemo(
    () => [...new Set(tasks.flatMap(({ assigneeName }) => assigneeName ?? []))].sort((a, b) => a.localeCompare(b)),
    [tasks],
  );
  const people = useMemo(() => [...new Set([...assignees, ...(members ?? []).map(({ name }) => name)])], [assignees, members]);
  const overdueCount = tasks.filter((task) => isOverdue(task, today)).length;
  // Nothing is overdue anymore: do not leave an empty board behind.
  const isOverdueOn = onlyOverdue && overdueCount > 0;

  const words = query.trim().toLowerCase();
  const shown = tasks
    .filter(
      (task) =>
        (!words || `${task.taskDescription} ${titles.get(task.meetingId) ?? ""}`.toLowerCase().includes(words)) &&
        (person === EVERYONE || task.assigneeName === person) &&
        (!isOverdueOn || isOverdue(task, today)),
    )
    .sort(byDueDate);
  const draggedTask = tasks.find(({ id }) => id === draggedId);

  const put = (task: Task) =>
    setTasks((current) => (current.some(({ id }) => id === task.id) ? current.map((other) => (other.id === task.id ? task : other)) : [task, ...current]));

  /** Shows the change at once and takes it back if it could not be saved. */
  async function change(task: Task, changes: Partial<TaskDetails>) {
    put({ ...task, ...changes });
    const result = await updateTaskAction(task.id, changes).catch(() => null);
    if (result?.success) return;
    put(task);
    toast.error(result?.error ?? "This could not be saved. Please check your connection and try again.");
  }

  function show(task?: Task) {
    setOpenTask(task);
    setIsDialogOpen(true);
  }

  function handleDragEnd({ over }: DragEndEvent) {
    setDraggedId(null);
    const column = COLUMNS.find(({ status }) => status === over?.id);
    if (draggedTask && column && column.status !== draggedTask.status) void change(draggedTask, { status: column.status });
  }

  const renderCard = (task: Task, isOverlay = false) => (
    <TaskCard
      key={task.id}
      task={task}
      meetingTitle={titles.get(task.meetingId) ?? "Meeting"}
      workspaceSlug={workspaceSlug}
      canEdit={canEdit}
      onEdit={() => show(task)}
      onChange={(changes) => change(task, changes)}
      isOverlay={isOverlay}
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-3 sm:gap-3 lg:px-6">
        <div className="relative min-w-0 flex-1 basis-full sm:max-w-sm sm:basis-0">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search tasks"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search tasks or meetings"
            className="h-10 pl-9 text-base md:h-9 md:text-sm"
          />
        </div>
        <div className="min-w-0 max-sm:flex-1 max-sm:*:w-full">
          <NativeSelect aria-label="Whose tasks" value={person} onChange={(event) => setPerson(event.target.value)} className="h-10 text-base sm:max-w-48 md:h-9 md:text-sm">
            <NativeSelectOption value={EVERYONE}>Everyone</NativeSelectOption>
            {assignees.map((name) => (
              <NativeSelectOption key={name} value={name}>{name}</NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {overdueCount > 0 && (
          <Button
            variant="outline"
            aria-pressed={isOverdueOn}
            onClick={() => setOnlyOverdue(!isOverdueOn)}
            className={cn("h-10 text-red-700 md:h-9 dark:text-red-400", isOverdueOn && "border-destructive/40 bg-destructive/10 hover:bg-destructive/15 dark:bg-destructive/15")}
          >
            <CalendarClock /> {overdueCount} overdue {isOverdueOn && <X aria-hidden />}
          </Button>
        )}
        {canEdit && meetings.length > 0 && (
          <Button onClick={() => show()} className="h-10 sm:ml-auto md:h-9">
            <Plus /> New task
          </Button>
        )}
      </div>

      <DndContext
        sensors={sensors}
        autoScroll={{ acceleration: 3 }} // The default skips a whole column on phones
        onDragStart={({ active }) => setDraggedId(String(active.id))}
        onDragCancel={() => setDraggedId(null)}
        onDragEnd={handleDragEnd}
      >
        <div className={cn("flex-1 overflow-x-auto p-4 scroll-px-4 scrollbar-none lg:p-6", !draggedId && "max-lg:snap-x max-lg:snap-mandatory")}>
          {/* Phones show one column at a time with the next one peeking in */}
          <div className="grid h-full grid-flow-col auto-cols-[86%] grid-rows-[minmax(0,1fr)] gap-3 sm:auto-cols-[46%] lg:min-w-[800px] lg:auto-cols-fr lg:gap-6">
            {COLUMNS.map((column) => {
              const cards = shown.filter(({ status }) => status === column.status);
              return (
                <TaskColumn key={column.status} {...column} count={cards.length}>
                  {cards.length > 0 ? (
                    cards.map((task) => renderCard(task))
                  ) : (
                    <div className="flex h-40 flex-col items-center justify-center p-4 text-center">
                      <CheckCircle2 className="mb-2 size-6 text-muted-foreground/40" />
                      <p className="text-sm text-muted-foreground">{tasks.length > 0 && shown.length === 0 ? "No task matches" : "No tasks here"}</p>
                    </div>
                  )}
                </TaskColumn>
              );
            })}
          </div>
        </div>
        <DragOverlay>{draggedTask && renderCard(draggedTask, true)}</DragOverlay>
      </DndContext>

      <TaskDialog
        isOpen={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        task={openTask}
        meetings={meetings}
        people={people}
        onSaved={put}
        onDelete={(task) =>
          deleteTaskWithUndo(task, {
            onRemoved: () => setTasks((current) => current.filter(({ id }) => id !== task.id)),
            onRestored: put,
          })
        }
      />
    </div>
  );
}

type TaskColumnProps = Omit<(typeof COLUMNS)[number], "status"> & { status: string; count: number; children: React.ReactNode };

function TaskColumn({ status, title, color, header, count, children }: TaskColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: status });

  return (
    <section
      ref={setNodeRef}
      aria-label={title}
      className={cn(
        "flex h-full min-w-0 snap-start flex-col overflow-hidden rounded-2xl border transition-colors duration-200",
        isOver ? "border-primary bg-primary/5 ring-2 ring-primary/30" : "border-border bg-card/60",
      )}
    >
      <h2 className={cn("flex items-center gap-2 border-b px-4 py-3 text-sm font-bold", header, color)}>
        {title}
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full border border-border bg-background px-1 text-[11px] font-semibold tabular-nums text-muted-foreground">{count}</span>
      </h2>
      <div className="flex-1 space-y-3 overflow-y-auto p-3 scrollbar-thin">{children}</div>
    </section>
  );
}
