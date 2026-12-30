import { prisma } from "@/lib/prisma";
import { getUser } from "@/lib/session";
import type { User } from "@/lib/auth";
import type { Prisma } from "@/generated/prisma/client";
import type { WorkspaceRole } from "@/generated/prisma/enums";

/**
 * Permission checks for server actions, pages and API routes. Server actions are public
 * HTTP endpoints, so each one has to check the caller itself: hiding a button in the UI, or
 * protecting the page it sits on, does not protect the action.
 *
 * Checks return a result instead of throwing, because Next.js hides thrown messages in
 * production. Usage:
 *
 *   const access = await authorizeMeeting(meetingId, "MEMBER");
 *   if (!access.success) return access;
 */

export interface AccessDenied {
  success: false;
  error: string;
}

export interface WorkspaceAccess {
  success: true;
  user: User;
  workspaceId: string;
  role: WorkspaceRole;
}

/** VIEWER reads, MEMBER edits meetings and tasks, ADMIN and OWNER manage the workspace. */
const ROLE_RANK: Record<WorkspaceRole, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };

const denied = (error: string): AccessDenied => ({ success: false, error });

async function authorize(
  workspace: Prisma.WorkspaceWhereInput,
  minRole: WorkspaceRole,
  notFoundError: string
): Promise<WorkspaceAccess | AccessDenied> {
  const user = await getUser();
  if (!user) return denied("Please sign in to continue.");

  const membership = await prisma.workspaceMember.findFirst({
    where: { userId: user.id, workspace },
    select: { workspaceId: true, role: true },
  });
  if (!membership) return denied(notFoundError);
  if (ROLE_RANK[membership.role] < ROLE_RANK[minRole]) {
    return denied("You do not have permission to do this in this workspace.");
  }
  return { success: true, user, ...membership };
}

// Arguments of server actions come straight from the network and may not be strings at all.
// String() stops an object from being read as a database filter.

export function authorizeWorkspace(workspaceSlug: string, minRole: WorkspaceRole) {
  return authorize({ slug: String(workspaceSlug) }, minRole, "Workspace not found.");
}

export function authorizeWorkspaceById(workspaceId: string, minRole: WorkspaceRole) {
  return authorize({ id: String(workspaceId) }, minRole, "Workspace not found.");
}

/**
 * Checks the caller's role in the workspace that owns the meeting. The workspace is looked
 * up from the meeting, never taken from the caller. A meeting the caller may not see gives
 * the same answer as one that does not exist.
 */
export function authorizeMeeting(meetingId: string, minRole: WorkspaceRole) {
  return authorize({ meetings: { some: { id: String(meetingId) } } }, minRole, "Meeting not found.");
}

/**
 * App administrators run the installation: the Google Drive account and the API key pool are
 * shared by every workspace. A workspace role is not enough for these, because anyone can
 * sign up and own a workspace. Set APP_ADMIN_EMAILS to a comma-separated list; when it is
 * empty, nobody is an administrator.
 */
export function isAppAdmin(user: Pick<User, "email" | "emailVerified"> | null): boolean {
  if (!user?.emailVerified) return false;
  return (process.env.APP_ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
    .includes(user.email.toLowerCase());
}
