"use server";

import { prisma } from "@/lib/prisma";
import { authorizeWorkspace } from "@/lib/access";
import { revalidatePath } from "next/cache";

export async function saveIntegrationAction(
  workspaceSlug: string,
  type: "SLACK" | "JIRA" | "LINEAR" | "NOTION",
  data: {
    webhookUrl?: string;
    apiKey?: string;
    projectKey?: string;
    teamId?: string;
  }
) {
  const access = await authorizeWorkspace(workspaceSlug, "ADMIN");
  if (!access.success) return access;

  await prisma.workspaceIntegration.upsert({
    where: { workspaceId_type: { workspaceId: access.workspaceId, type } },
    create: { workspaceId: access.workspaceId, type, isActive: true, ...data },
    update: { isActive: true, ...data },
  });

  revalidatePath(`/workspace/${workspaceSlug}/settings/integrations`);
  return { success: true as const };
}

export async function deleteIntegrationAction(
  workspaceSlug: string,
  type: "SLACK" | "JIRA" | "LINEAR" | "NOTION"
) {
  const access = await authorizeWorkspace(workspaceSlug, "ADMIN");
  if (!access.success) return access;

  await prisma.workspaceIntegration.deleteMany({
    where: { workspaceId: access.workspaceId, type },
  });

  revalidatePath(`/workspace/${workspaceSlug}/settings/integrations`);
  return { success: true as const };
}
