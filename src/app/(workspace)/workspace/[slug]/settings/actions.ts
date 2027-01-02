"use server";

import { revalidatePath } from "next/cache";
import { authorizeWorkspace, type AccessDenied } from "@/lib/access";
import { sendDeletionCode } from "@/lib/deletion/code";
import { EmailLimitError } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import { getUser } from "@/lib/session";
import { findWorkspaceNameProblem } from "@/lib/workspace-name";

type Result = { success: true } | AccessDenied;

export async function renameWorkspaceAction(slug: string, name: string): Promise<Result> {
  const access = await authorizeWorkspace(slug, "ADMIN");
  if (!access.success) return access;

  const newName = String(name).trim();
  const problem = findWorkspaceNameProblem(newName);
  if (problem) return { success: false, error: problem };

  await prisma.workspace.update({ where: { id: access.workspaceId }, data: { name: newName } });
  revalidatePath("/", "layout"); // The name is on every screen
  return { success: true };
}

/** Emails the code that DELETE /api/account asks for. */
export async function sendDeletionCodeAction(): Promise<Result> {
  const user = await getUser();
  if (!user) return { success: false, error: "Please sign in to continue." };
  try {
    await sendDeletionCode(user);
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof EmailLimitError ? error.message : "The email could not be sent. Please try again in a few minutes." };
  }
}
