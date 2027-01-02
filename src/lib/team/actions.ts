"use server";

import { revalidatePath } from "next/cache";
import { WorkspaceRole } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { authorizeWorkspace, type AccessDenied } from "@/lib/access";
import { isEmailAddress } from "@/lib/email-address";
import { prisma } from "@/lib/prisma";
import { getUser } from "@/lib/session";
import { acceptInvitation, findInvitation, isInvited, sendInvitation } from "./invitations";
import { canManage, getInviteRoles } from "./roles";
import { MAX_INVITES_AT_ONCE, type InviteResult } from "./types";

type Result = { success: true } | AccessDenied;

const DONE = { success: true } as const;
const fail = (error: string): AccessDenied => ({ success: false, error });

const SIGN_IN = "Please sign in to continue.";
const NOT_ALLOWED = "You do not have permission to do this in this workspace.";
const NOT_VALID = "This invitation is not valid anymore. Please ask for a new one.";

/** Settings show the team, and the names are offered in every meeting. */
const refreshWorkspace = (slug: string) => revalidatePath(`/workspace/${slug}`, "layout");

/** Invites everybody it can. Whoever could not be invited is in `problems`, with the reason. */
export async function inviteAction(slug: string, emails: string[], role: WorkspaceRole): Promise<InviteResult | AccessDenied> {
  const access = await authorizeWorkspace(slug, "ADMIN");
  if (!access.success) return access;
  if (!getInviteRoles(access.role).some((entry) => entry.role === role)) return fail(NOT_ALLOWED);

  const addresses = [...new Set((Array.isArray(emails) ? emails : []).map((email) => String(email).trim().toLowerCase()).filter(Boolean))];
  if (addresses.length === 0) return fail("Please enter an email address.");
  if (addresses.length > MAX_INVITES_AT_ONCE) return fail(`You can invite ${MAX_INVITES_AT_ONCE} people at once.`);

  const [workspace, members, open] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({ where: { id: access.workspaceId }, select: { id: true, name: true } }),
    prisma.workspaceMember.findMany({ where: { workspaceId: access.workspaceId, user: { email: { in: addresses } } }, select: { user: { select: { email: true } } } }),
    prisma.invitation.findMany({ where: { workspaceId: access.workspaceId, email: { in: addresses }, acceptedAt: null }, select: { email: true, role: true } }),
  ]);
  const known = new Set(members.map(({ user }) => user.email));
  const ofOwners = new Set(open.filter((invitation) => !canManage(access.role, invitation.role)).map(({ email }) => email));

  const results = await Promise.all(
    addresses.map(async (email) => {
      if (!isEmailAddress(email)) return { email, problem: "This is not an email address." };
      if (known.has(email)) return { email, problem: "Is already in this workspace." };
      if (ofOwners.has(email)) return { email, problem: "An owner has already invited this person." };
      return { email, problem: await sendInvitation({ email, role, workspace, inviter: access.user }) };
    }),
  );
  refreshWorkspace(slug);
  return {
    success: true,
    invited: results.filter(({ problem }) => !problem).map(({ email }) => email),
    problems: results.flatMap(({ email, problem }) => (problem ? { email, problem } : [])),
  };
}

export async function resendInvitationAction(slug: string, invitationId: string): Promise<Result> {
  const access = await authorizeWorkspace(slug, "ADMIN");
  if (!access.success) return access;
  const invitation = await findManageable(access, invitationId);
  if (!invitation) return fail("This invitation is not there anymore.");

  const { email, role, workspace } = invitation;
  const problem = await sendInvitation({ email, role, workspace, inviter: access.user });
  refreshWorkspace(slug);
  return problem ? fail(problem) : DONE;
}

/** The link in the email stops working. */
export async function cancelInvitationAction(slug: string, invitationId: string): Promise<Result> {
  const access = await authorizeWorkspace(slug, "ADMIN");
  if (!access.success) return access;
  const invitation = await findManageable(access, invitationId);
  if (invitation) await prisma.invitation.deleteMany({ where: { workspaceId: access.workspaceId, email: invitation.email, acceptedAt: null } });
  refreshWorkspace(slug);
  return DONE;
}

async function findManageable(access: { workspaceId: string; role: WorkspaceRole }, invitationId: string) {
  const invitation = await prisma.invitation.findFirst({
    where: { id: String(invitationId), workspaceId: access.workspaceId, acceptedAt: null },
    select: { email: true, role: true, workspace: { select: { id: true, name: true } } },
  });
  return invitation && canManage(access.role, invitation.role) ? invitation : null;
}

/** Returns the page to open. */
export async function acceptInvitationAction(token: string): Promise<{ success: true; path: string } | AccessDenied> {
  const user = await getUser();
  if (!user) return fail(SIGN_IN);
  const slug = await acceptInvitation(token, user);
  if (!slug) return fail(NOT_VALID);
  revalidatePath("/", "layout"); // The list of workspaces is on every screen
  return { success: true, path: `/workspace/${slug}` };
}

export async function declineInvitationAction(token: string): Promise<Result> {
  const user = await getUser();
  if (!user) return fail(SIGN_IN);
  const invitation = await findInvitation(token);
  if (invitation && isInvited(user, invitation)) await prisma.invitation.deleteMany({ where: { token: invitation.token, acceptedAt: null } });
  revalidatePath("/", "layout");
  return DONE;
}

export async function changeRoleAction(slug: string, memberId: string, role: WorkspaceRole): Promise<Result> {
  if (!Object.values(WorkspaceRole).includes(role)) return fail("Unknown role.");
  return changeTeam(slug, async (tx, actor) => {
    const member = await findOther(tx, actor, memberId);
    if (!member) return fail("This person is not in the workspace anymore.");
    if (!canManage(actor.role, member.role) || !canManage(actor.role, role)) return fail(NOT_ALLOWED);
    await tx.workspaceMember.update({ where: { id: member.id }, data: { role } });
    return DONE;
  });
}

/** Their meetings and tasks stay. */
export async function removeMemberAction(slug: string, memberId: string): Promise<Result> {
  return changeTeam(slug, async (tx, actor) => {
    const member = await findOther(tx, actor, memberId);
    if (!member) return DONE;
    if (!canManage(actor.role, member.role)) return fail(NOT_ALLOWED);
    await endMembership(tx, member);
    return DONE;
  });
}

export async function leaveWorkspaceAction(slug: string): Promise<Result> {
  return changeTeam(slug, async (tx, actor) => {
    if (actor.role === "OWNER") {
      const otherOwners = await tx.workspaceMember.count({ where: { workspaceId: actor.workspaceId, role: "OWNER", id: { not: actor.id } } });
      if (otherOwners === 0) return fail("You are the only owner. Please make somebody else an owner first.");
    }
    await endMembership(tx, actor);
    return DONE;
  });
}

interface Membership {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
}

/**
 * One change at a time for each workspace. Otherwise two owners who remove each other in the
 * same moment would leave it without any.
 */
async function changeTeam(slug: string, change: (tx: Prisma.TransactionClient, actor: Membership) => Promise<Result>): Promise<Result> {
  const access = await authorizeWorkspace(slug, "VIEWER");
  if (!access.success) return access;

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "workspaces" WHERE "id" = ${access.workspaceId} FOR UPDATE`;
    const actor = await tx.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: access.workspaceId, userId: access.user.id } } });
    return actor ? change(tx, actor) : fail("Workspace not found.");
  });
  if (result.success) revalidatePath("/", "layout");
  return result;
}

/** Nobody changes their own role by accident. */
const findOther = (tx: Prisma.TransactionClient, actor: Membership, memberId: string) =>
  tx.workspaceMember.findFirst({ where: { id: String(memberId), workspaceId: actor.workspaceId, userId: { not: actor.userId } } });

/** The database takes the person off their tasks. */
async function endMembership(tx: Prisma.TransactionClient, { id, workspaceId, userId }: Membership): Promise<void> {
  const { email } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  await tx.transcriptAlert.deleteMany({ where: { userId, meeting: { workspaceId } } }); // They have the title of the meeting in them
  await tx.invitation.deleteMany({ where: { workspaceId, email } }); // Or they could come right back
  await tx.workspaceMember.delete({ where: { id } });
}
