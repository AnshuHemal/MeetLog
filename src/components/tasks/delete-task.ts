import { toast } from "sonner";
import { deleteTaskAction, restoreTaskAction } from "@/lib/tasks/actions";
import type { Task } from "@/lib/tasks/types";

interface TaskListChanges {
  onRemoved: () => void;
  /** The task is back, possibly with a new id. */
  onRestored: (task: Task) => void;
}

const UNDO_MS = 8000;

/** Deletes right away and offers to undo it, instead of asking first. */
export async function deleteTaskWithUndo(task: Task, { onRemoved, onRestored }: TaskListChanges): Promise<void> {
  onRemoved();
  const result = await deleteTaskAction(task.id).catch(() => null);
  if (!result?.success) {
    onRestored(task);
    toast.error(result?.error ?? "The task could not be deleted. Please check your connection and try again.");
    return;
  }

  toast.success("Task deleted", {
    duration: UNDO_MS,
    action: {
      label: "Undo",
      onClick: async () => {
        const restored = await restoreTaskAction(task).catch(() => null);
        if (restored?.success) onRestored(restored.task);
        else toast.error(restored?.error ?? "The task could not be brought back. Please check your connection.");
      },
    },
  });
}
