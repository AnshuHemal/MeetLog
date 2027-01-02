import type { Prisma } from "@/generated/prisma/client";

/**
 * A task has the name of a person, because most people in a meeting have no account. When it is
 * exactly the name of a member, the task belongs to that member too. Part of a name is not
 * enough: "Amit" could be anybody.
 */

const toKey = (name: string) => name.replace(/\s+/g, " ").trim().toLowerCase();

/** Looks up the membership for a name. */
export type MemberFinder = (name: string | null | undefined) => string | null;

export async function loadMemberFinder(db: Prisma.TransactionClient, workspace: Prisma.WorkspaceWhereInput): Promise<MemberFinder> {
  const members = await db.workspaceMember.findMany({ where: { workspace }, select: { id: true, user: { select: { name: true } } } });
  const ids = new Map<string, string | null>();
  for (const { id, user } of members) {
    const key = toKey(user.name);
    ids.set(key, ids.has(key) ? null : id); // With two of the same name, it is not clear who is meant
  }
  return (name) => (name && ids.get(toKey(name))) || null;
}

/** For a meeting, when its workspace is not at hand. */
export const ofMeeting = (meetingId: string): Prisma.WorkspaceWhereInput => ({ meetings: { some: { id: meetingId } } });

/** When somebody joins, the tasks with their name may have been waiting for them. */
export async function linkTasksToMembers(tx: Prisma.TransactionClient, workspaceId: string): Promise<void> {
  const [findMember, tasks] = [
    await loadMemberFinder(tx, { id: workspaceId }),
    await tx.actionItem.findMany({ where: { meeting: { workspaceId }, assigneeMemberId: null, assigneeName: { not: null } }, select: { id: true, assigneeName: true } }),
  ];
  const taskIds = new Map<string, string[]>();
  for (const { id, assigneeName } of tasks) {
    const memberId = findMember(assigneeName);
    if (memberId) taskIds.set(memberId, [...(taskIds.get(memberId) ?? []), id]);
  }
  for (const [assigneeMemberId, ids] of taskIds) {
    await tx.actionItem.updateMany({ where: { id: { in: ids } }, data: { assigneeMemberId } });
  }
}
