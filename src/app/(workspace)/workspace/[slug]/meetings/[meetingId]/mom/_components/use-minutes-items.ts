import { startTransition, useMemo, useOptimistic } from "react";
import { toast } from "sonner";
import { changeHeadingAction, deletePointAction, movePointAction, restorePointAction, savePointAction, shiftPointAction } from "@/lib/minutes/actions";
import type { MinutesPlace, MinutesPoint } from "@/lib/minutes/types";
import { createTaskAction, deleteTaskAction, restoreTaskAction, updateTaskAction } from "@/lib/tasks/actions";
import { NEW_TASK, type Task } from "@/lib/tasks/types";
import { isInSameList, NO_EXTRAS, toItems, type MinutesItem, type PointExtras } from "@/lib/minutes/sections";

const UNDO_MS = 8000;

/** What a person writes into a line. */
export type ItemValues = Pick<MinutesItem, "text" | "ownerName" | "dueDate" | "dueText" | keyof PointExtras>;

type Heading = Pick<PointExtras, "topic" | "subtopic">;
type HeadingChanges = { name: string } | { isNumbered: boolean };

type Change =
  | { type: "save"; item: MinutesItem }
  | { type: "remove"; id: string }
  | { type: "shift"; id: string; by: 1 | -1 }
  | { type: "move"; id: string; to: MinutesPlace }
  | { type: "heading"; heading: Heading; changes: HeadingChanges };

function applyChange(items: MinutesItem[], change: Change): MinutesItem[] {
  if (change.type === "save") {
    const { item } = change;
    return items.some(({ id }) => id === item.id) ? items.map((other) => (other.id === item.id ? item : other)) : [...items, item];
  }
  if (change.type === "heading") return items.map((item) => changeHeadingOf(item, change.heading, change.changes));

  const item = items.find(({ id }) => id === change.id);
  if (!item) return items;
  const others = items.filter(({ id }) => id !== change.id);
  if (change.type === "remove") return others;
  if (change.type === "move") return [...others, { ...item, ...NO_EXTRAS, place: change.to, isFromAi: false }];

  const list = items.filter((other) => isInSameList(other, item));
  const neighbor = list[list.indexOf(item) + change.by];
  return neighbor ? items.map((other) => (other === item ? neighbor : other === neighbor ? item : other)) : items;
}

function changeHeadingOf(item: MinutesItem, heading: Heading, changes: HeadingChanges): MinutesItem {
  // A new name for a main heading is also for the points that have another one below it
  const isForAll = "name" in changes && heading.subtopic === null;
  const isBelow = isInSameList({ ...item, subtopic: isForAll ? null : item.subtopic }, { ...heading, place: "DISCUSSED" });
  if (!isBelow) return item;
  if ("isNumbered" in changes) return { ...item, isStep: changes.isNumbered };
  return { ...item, ...(isForAll ? { topic: changes.name } : { subtopic: changes.name }) };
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

  function add(place: MinutesPlace, values: ItemValues) {
    const { text, ownerName, dueDate, dueText, topic, subtopic, isStep, isDone } = values;
    const item: MinutesItem = { ...values, id: `new-${crypto.randomUUID()}`, place, text: text.trim(), saidAt: null, isFromAi: false };
    return run({ type: "save", item }, () =>
      place === "ACTION"
        ? createTaskAction(meetingId, { ...NEW_TASK, taskDescription: text, assigneeName: ownerName, dueDate, dueText })
        : savePointAction(meetingId, { section: place, text, ownerName, topic, subtopic, isStep, isDone }),
    );
  }

  function change(item: MinutesItem, { text, ownerName, dueDate, dueText, topic, subtopic, isStep, isDone }: ItemValues) {
    const { id, place } = item;
    return run({ type: "save", item: { ...item, text: text.trim(), ownerName, dueDate, dueText, topic, subtopic, isStep, isDone, isFromAi: false } }, () =>
      place === "ACTION"
        ? updateTaskAction(id, { taskDescription: text, assigneeName: ownerName, dueDate, dueText })
        : savePointAction(meetingId, { id, section: place, text, ownerName, topic, subtopic, isStep, isDone }),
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

  const changeHeading = (heading: Heading, changes: HeadingChanges) => run({ type: "heading", heading, changes }, () => changeHeadingAction(meetingId, heading, changes));

  return { items, add, change, remove, shift, move, changeHeading };
}

export type MinutesEditor = Omit<ReturnType<typeof useMinutesItems>, "items">;
