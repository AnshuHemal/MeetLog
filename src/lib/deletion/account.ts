import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getDeletionCodeKey } from "./code";
import { deleteWorkspace } from "./workspace";

/** What happens to each workspace of a person who deletes their account. */
export interface AccountDeletionPlan {
  /** Nobody else is in there. */
  deleted: { id: string; name: string; meetings: number }[];
  /** Others are in there, but no other owner. */
  handedOver: { id: string; name: string; newOwner: { memberId: string; name: string } }[];
}

export async function planAccountDeletion(userId: string, db: Prisma.TransactionClient = prisma): Promise<AccountDeletionPlan> {
  const memberships = await db.workspaceMember.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: {
      role: true,
      workspace: {
        select: {
          id: true,
          name: true,
          _count: { select: { meetings: true } },
          members: {
            where: { userId: { not: userId } },
            // Owners first, viewers last, and whoever is there longest
            orderBy: [{ role: "asc" }, { createdAt: "asc" }],
            select: { id: true, role: true, user: { select: { name: true } } },
          },
        },
      },
    },
  });

  const plan: AccountDeletionPlan = { deleted: [], handedOver: [] };
  for (const { role, workspace } of memberships) {
    const { id, name, members } = workspace;
    const [next] = members;
    if (!next) plan.deleted.push({ id, name, meetings: workspace._count.meetings });
    else if (role === "OWNER" && next.role !== "OWNER") {
      plan.handedOver.push({ id, name, newOwner: { memberId: next.id, name: next.user.name } });
    }
  }
  return plan;
}

/** Returns false when some recordings could not be deleted. The account is still there then. */
export async function deleteAccount(user: { id: string; email: string }): Promise<boolean> {
  const { deleted } = await planAccountDeletion(user.id);
  for (const { id } of deleted) {
    if (!(await deleteWorkspace(id))) return false;
  }

  await prisma.$transaction(async (tx) => {
    const { handedOver } = await planAccountDeletion(user.id, tx);
    await tx.workspaceMember.updateMany({
      where: { id: { in: handedOver.map(({ newOwner }) => newOwner.memberId) } },
      data: { role: "OWNER" },
    });

    // The database deletes the rest along with the person, but it would keep these.
    await tx.aIChatMessage.deleteMany({ where: { userId: user.id } });
    await tx.invitation.deleteMany({ where: { email: user.email } });
    const codes = ["email-verification", "sign-in", "forget-password"].map((type) => `${type}-otp-${user.email}`);
    await tx.verification.deleteMany({ where: { identifier: { in: [...codes, getDeletionCodeKey(user.id)] } } });
    await tx.user.delete({ where: { id: user.id } });
  });
  return true;
}
