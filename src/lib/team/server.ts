import { prisma } from "@/lib/prisma";
import { getInvitationPath } from "./invitations";
import type { SentInvitation, TeamMember } from "./types";

/** Owners first, and whoever is there longest. */
export async function loadTeam(workspaceId: string, ownId: string): Promise<TeamMember[]> {
  const rows = await prisma.workspaceMember.findMany({
    where: { workspaceId },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    select: { id: true, role: true, createdAt: true, user: { select: { id: true, name: true, email: true, image: true } } },
  });
  return rows.map(({ id, role, createdAt, user }) => ({
    id,
    role,
    name: user.name || user.email,
    email: user.email,
    image: user.image,
    joinedAt: createdAt.toISOString(),
    isYou: user.id === ownId,
  }));
}

/** Only for owners and admins, because the addresses and links are not for everybody. */
export async function loadSentInvitations(workspaceId: string): Promise<SentInvitation[]> {
  const rows = await prisma.invitation.findMany({
    where: { workspaceId, acceptedAt: null },
    orderBy: { createdAt: "desc" },
    distinct: ["email"],
    select: { id: true, email: true, role: true, expiresAt: true, token: true },
  });
  return rows.map(({ id, email, role, expiresAt, token }) => ({
    id,
    email,
    role,
    expiresAt: expiresAt.toISOString(),
    isExpired: expiresAt <= new Date(),
    path: getInvitationPath(token),
  }));
}
