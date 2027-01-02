import type { WorkspaceRole } from "@/generated/prisma/enums";

/** How many addresses fit into one go. */
export const MAX_INVITES_AT_ONCE = 10;

export interface TeamMember {
  /** Of the membership, not of the person. */
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: WorkspaceRole;
  joinedAt: string;
  isYou: boolean;
}

/** An invitation that nobody has accepted yet, as owners and admins see it. */
export interface SentInvitation {
  id: string;
  email: string;
  role: WorkspaceRole;
  expiresAt: string;
  isExpired: boolean;
  /** Where the link in the email goes. It only works for the person with this address. */
  path: string;
}

/** An invitation as the invited person sees it. */
export interface ReceivedInvitation {
  token: string;
  email: string;
  role: WorkspaceRole;
  workspaceName: string;
  inviterName: string;
}

export interface InviteResult {
  success: true;
  invited: string[];
  /** Who could not be invited, and why. */
  problems: { email: string; problem: string }[];
}
