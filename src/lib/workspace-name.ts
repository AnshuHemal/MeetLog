export const MAX_WORKSPACE_NAME_LENGTH = 64;

/** Returns what is wrong with a name, or null. Expects it without spaces around it. */
export function findWorkspaceNameProblem(name: string): string | null {
  if (!name) return "Workspace name is required.";
  if (name.length < 2) return "Name must be at least 2 characters.";
  if (name.length > MAX_WORKSPACE_NAME_LENGTH) return `Name must be ${MAX_WORKSPACE_NAME_LENGTH} characters or fewer.`;
  return null;
}
