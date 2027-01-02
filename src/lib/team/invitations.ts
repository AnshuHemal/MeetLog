import { randomBytes } from "crypto";
import { siteConfig } from "@/config/site";
import type { WorkspaceRole } from "@/generated/prisma/enums";
import { returnToDailyLimit, takeFromDailyLimit } from "@/lib/daily-email-limit";
import { sendInviteEmail } from "@/lib/email";
import { EmailLimitError } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import { linkTasksToMembers } from "@/lib/tasks/members";
import { getRole } from "./roles";
import type { ReceivedInvitation } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
export const INVITATION_DAYS = 7;
const INVITES_A_DAY_PER_PERSON = 30;

export const getInvitationPath = (token: string) => `/invite/${token}`;
const getExpiry = () => new Date(Date.now() + INVITATION_DAYS * DAY_MS);

interface Inviter {
  id: string;
  name: string;
}

interface InvitationEmail {
  email: string;
  role: WorkspaceRole;
  workspace: { id: string; name: string };
  inviter: Inviter;
}

/**
 * Invites somebody, or does it once more: an open invitation gets seven new days, and the links
 * in the earlier emails work again. Returns what went wrong, or null.
 */
export async function sendInvitation({ email, role, workspace, inviter }: InvitationEmail): Promise<string | null> {
  const limit = { key: `invites:${inviter.id}`, max: INVITES_A_DAY_PER_PERSON, problem: `You can send ${INVITES_A_DAY_PER_PERSON} invitations a day. Please try again tomorrow.` };
  const emails = { share: "messages" as const, personal: [limit], amount: 1 };
  const limitProblem = await takeFromDailyLimit(emails);
  if (limitProblem) return limitProblem;

  const open = await prisma.invitation.findFirst({ where: { workspaceId: workspace.id, email, acceptedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true } });
  const data = { role, invitedById: inviter.id, expiresAt: getExpiry() };
  const invitation = open
    ? await prisma.invitation.update({ where: { id: open.id }, data })
    : await prisma.invitation.create({ data: { ...data, workspaceId: workspace.id, email, token: randomBytes(32).toString("hex") } });

  try {
    await sendInviteEmail({
      to: email,
      inviterName: inviter.name,
      workspaceName: workspace.name,
      roleAbout: getRole(role).about,
      inviteUrl: siteConfig.url + getInvitationPath(invitation.token),
      days: INVITATION_DAYS,
    });
    return null;
  } catch (error) {
    // The invitation stays. Its link can still be copied, or the email sent again.
    await returnToDailyLimit(emails);
    return error instanceof EmailLimitError ? `${error.message} You can also copy the link.` : "The email could not be sent. Please try again in a few minutes, or copy the link.";
  }
}

const receivedFields = {
  token: true,
  email: true,
  role: true,
  workspace: { select: { name: true, slug: true } },
  invitedBy: { select: { name: true } },
} as const;

interface ReceivedRow {
  token: string;
  email: string;
  role: WorkspaceRole;
  workspace: { name: string };
  invitedBy: { name: string };
}

const toReceived = ({ token, email, role, workspace, invitedBy }: ReceivedRow): ReceivedInvitation => ({ token, email, role, workspaceName: workspace.name, inviterName: invitedBy.name });

/** Null when it was cancelled, accepted or is too old. */
export async function findInvitation(token: string): Promise<ReceivedInvitation | null> {
  const row = await prisma.invitation.findFirst({ where: { token: String(token), acceptedAt: null, expiresAt: { gt: new Date() } }, select: receivedFields });
  return row && toReceived(row);
}

/** For the sign-in pages, which get the address of an invitation as the page to open afterwards. */
export async function findInvitationAt(path: string): Promise<ReceivedInvitation | null> {
  const token = path.match(/^\/invite\/([0-9a-f]{64})$/)?.[1];
  return token ? findInvitation(token) : null;
}

/** Where an invitation has already led this person, so that an old link still opens the right place. */
export async function findJoinedWorkspace(token: string, userId: string): Promise<string | null> {
  const row = await prisma.invitation.findFirst({
    where: { token: String(token), workspace: { members: { some: { userId } } } },
    select: { workspace: { select: { slug: true } } },
  });
  return row?.workspace.slug ?? null;
}

/** For people who sign in without the link from the email. */
export async function loadReceivedInvitations(user: { id: string; email: string; emailVerified: boolean }): Promise<ReceivedInvitation[]> {
  if (!user.emailVerified) return [];
  const rows = await prisma.invitation.findMany({
    where: { email: user.email.toLowerCase(), acceptedAt: null, expiresAt: { gt: new Date() }, workspace: { members: { none: { userId: user.id } } } },
    orderBy: { createdAt: "desc" },
    distinct: ["workspaceId"],
    select: receivedFields,
  });
  return rows.map(toReceived);
}

/** Only the person with this address may use it, and only once they have shown that it is theirs. */
export const isInvited = (user: { email: string; emailVerified: boolean }, { email }: { email: string }) => user.emailVerified && user.email.toLowerCase() === email.toLowerCase();

/** Returns the address of the workspace, or null when the invitation is not good anymore. */
export async function acceptInvitation(token: string, user: { id: string; email: string; emailVerified: boolean }): Promise<string | null> {
  const invitation = await prisma.invitation.findUnique({ where: { token: String(token) }, include: { workspace: { select: { slug: true } } } });
  if (!invitation || !isInvited(user, invitation)) return null;
  const { id, workspaceId, email, role, workspace } = invitation;

  const isIn = await prisma.$transaction(async (tx) => {
    // Checked while writing, because it can be cancelled in this very moment
    const { count } = await tx.invitation.updateMany({ where: { id, acceptedAt: null, expiresAt: { gt: new Date() } }, data: { acceptedAt: new Date() } });
    if (count === 0) return false;

    await tx.workspaceMember.createMany({ data: { workspaceId, userId: user.id, role }, skipDuplicates: true });
    await tx.invitation.deleteMany({ where: { workspaceId, email, acceptedAt: null } });
    await linkTasksToMembers(tx, workspaceId);
    return true;
  });
  return isIn ? workspace.slug : null;
}
