import { toast } from "sonner";

/**
 * Runs a save whose result is already shown on screen. If the server refuses it or cannot
 * be reached, the change is undone and the user is told, so nobody mistakes it for saved.
 */
export async function saveOrUndo(
  save: () => Promise<{ success: boolean; error?: string }>,
  undo: () => void
): Promise<void> {
  let error: string | undefined;
  try {
    const result = await save();
    if (result.success) return;
    error = result.error;
  } catch (err) {
    console.error("Save failed:", err);
  }
  undo();
  toast.error(error ?? "Your change could not be saved. Please check your connection and try again.", { duration: 8000 });
}
