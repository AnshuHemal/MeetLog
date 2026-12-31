import { startTransition, useMemo, useOptimistic } from "react";
import { toast } from "sonner";
import { deletePointAction, movePointAction, restorePointAction, savePointAction, shiftPointAction } from "@/lib/minutes/actions";
import type { MinutesPlace, MinutesPoint } from "@/lib/minutes/types";
import { createTaskAction, deleteTaskAction, restoreTaskAction, updateTaskAction } from "@/lib/tasks/actions";
import { NEW_TASK, type Task } from "@/lib/tasks/types";
import { toItems, type MinutesItem } from "@/lib/minutes/sections";

const UNDO_MS = 8000;

/** What a person writes into a line. */
export type ItemValues = Pick<MinutesItem, "text" | "ownerName" | "dueDate">;

type Change =
  | { type: "save"; item: MinutesItem }
  | { type: "remove"; id: string }
  | { type: "shift"; id: string; by: 1 | -1 }
  | { type: "move"; id: string; to: MinutesPlace };

function applyChange(items: MinutesItem[], change: Change): MinutesItem[] {
  if (change.type === "save") {
    const { item } = change;
    return items.some(({ id }) => id === item.id) ? items.map((other) => (other.id === item.id ? item : other)) : [...items, item];
  }
  const item = items.find(({ id }) => id === change.id);
  if (!item) return items;
  const others = items.filter(({ id }) => id !== change.id);
  if (change.type === "remove") return others;
  if (change.type === "move") return [...others, { ...item, place: change.to, isFromAi: false }];

  const section = items.filter(({ place }) => place === item.place);
  const neighbor = section[section.indexOf(item) + change.by];
  return neighbor ? items.map((other) => (other === item ? neighbor : other === neighbor ? item : other)) : items;
}

/**
 * The lines of the MOM. Every change is on screen right away, and gone again if the server refuses
 * it. Work to do is saved as a task of the meeting, everything else as a point.
 */
export function useMinutesItems(meetingId: string, points: MinutesPoint[], tasks: Task[]) {
  const saved = useMemo(() => toItems(points, tasks), [points, tasks]);
  const [items, applyOptimistic] = useOptimistic(saved, applyChange);

  /** True when it was saved. */
  const run = (change: Change | null, save: () => Promise<{ success: boolean; error?: string }>) =>
    new Promise<boolean>((resolve) => {
      startTransition(async () => {
        if (change) applyOptimistic(change);
        const result = await save().catch(() => null);
        if (!result?.success) toast.error(result?.error ?? "This could not be saved. Please check your connection and try again.");
        resolve(result?.success ?? false);
      });
    });

  function add(place: MinutesPlace, { text, ownerName, dueDate }: ItemValues) {
    const item: MinutesItem = { id: `new-${crypto.randomUUID()}`, place, text: text.trim(), ownerName, dueDate, saidAt: null, isFromAi: false };
    return run({ type: "save", item }, () =>
      place === "ACTION"
        ? createTaskAction(meetingId, { ...NEW_TASK, taskDescription: text, assigneeName: ownerName, dueDate })
        : savePointAction(meetingId, { section: place, text, ownerName }),
    );
  }

  function change(item: MinutesItem, { text, ownerName, dueDate }: ItemValues) {
    const { id, place } = item;
    return run({ type: "save", item: { ...item, text: text.trim(), ownerName, dueDate, isFromAi: false } }, () =>
      place === "ACTION"
        ? updateTaskAction(id, { taskDescription: text, assigneeName: ownerName, dueDate })
        : savePointAction(meetingId, { id, section: place, text, ownerName }),
    );
  }

  /** Deletes right away and offers to undo it, instead of asking first. */
  async function remove(item: MinutesItem) {
    const task = tasks.find(({ id }) => id === item.id);
    const point = points.find(({ id }) => id === item.id);
    const index = point ? points.filter(({ section }) => section === point.section).indexOf(point) : 0;

    const isRemoved = await run({ type: "remove", id: item.id }, () => (task ? deleteTaskAction(task.id) : deletePointAction(meetingId, item.id)));
    if (!isRemoved) return;
    toast.success("Point deleted", {
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => {
          if (task) void run(null, () => restoreTaskAction(task));
          else if (point) void run(null, () => restorePointAction(meetingId, point, index));
        },
      },
    });
  }

  const shift = (item: MinutesItem, by: 1 | -1) => run({ type: "shift", id: item.id, by }, () => shiftPointAction(meetingId, item.id, by));

  const move = (item: MinutesItem, to: MinutesPlace) =>
    run({ type: "move", id: item.id, to }, () => movePointAction(meetingId, { place: item.place, id: item.id }, to));

  return { items, add, change, remove, shift, move };
}

export type MinutesEditor = Omit<ReturnType<typeof useMinutesItems>, "items">;
