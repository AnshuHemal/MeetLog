import type { WorkspaceRole } from "@/generated/prisma/enums";

/** VIEWER reads, MEMBER edits meetings and tasks, ADMIN and OWNER manage the workspace. */
export const ROLE_RANK: Record<WorkspaceRole, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };

/** From the one that may do the most to the one that may do the least. */
export const ROLES: readonly { role: WorkspaceRole; label: string; about: string }[] = [
  { role: "OWNER", label: "Owner", about: "Can do everything, also delete the workspace" },
  { role: "ADMIN", label: "Admin", about: "Can also invite and remove people" },
  { role: "MEMBER", label: "Member", about: "Can add and edit meetings and tasks" },
  { role: "VIEWER", label: "Viewer", about: "Can read and listen, but change nothing" },
];

export const getRole = (role: WorkspaceRole) => ROLES.find((entry) => entry.role === role)!;

export const canInvite = (role: WorkspaceRole) => ROLE_RANK[role] >= ROLE_RANK.ADMIN;

/** Owners manage everybody. Admins manage those below them, so that they cannot lock out each other. */
export const canManage = (actor: WorkspaceRole, other: WorkspaceRole) => actor === "OWNER" || (actor === "ADMIN" && ROLE_RANK[other] < ROLE_RANK.ADMIN);

/** Nobody can give more than they may manage. A new person never starts as an owner. */
export const getInviteRoles = (actor: WorkspaceRole) => ROLES.filter(({ role }) => role !== "OWNER" && canManage(actor, role));
