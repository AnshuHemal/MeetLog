import { useWorkspaceSafe } from "@/components/providers/workspace-provider";

/** False for viewers of the workspace, who may only read. The server checks this again. */
export function useCanEdit(): boolean {
  return useWorkspaceSafe()?.currentUserRole !== "VIEWER";
}
