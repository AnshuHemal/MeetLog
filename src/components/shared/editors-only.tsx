"use client";

import { useCanEdit } from "@/hooks/use-can-edit";

/** Leaves out what viewers of a workspace may not do, such as uploading. The server checks it again. */
export function EditorsOnly({ children }: { children: React.ReactNode }) {
  return useCanEdit() ? children : null;
}
