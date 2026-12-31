"use server";

import { prisma } from "@/lib/prisma";
import { authorizeWorkspace } from "@/lib/access";
import { decryptCredential, encryptCredential } from "@/lib/integration-credentials";
import { revalidatePath } from "next/cache";

type IntegrationType = "SLACK" | "JIRA" | "LINEAR" | "NOTION";

const cleanText = (value: unknown) => (typeof value === "string" && value.trim()) || undefined;

/** Fields that are left empty keep their saved value. */
export async function saveIntegrationAction(
  workspaceSlug: string,
  type: IntegrationType,
  data: {
    webhookUrl?: string;
    apiKey?: string;
    projectKey?: string;
    teamId?: string;
  }
) {
  const access = await authorizeWorkspace(workspaceSlug, "ADMIN");
  if (!access.success) return access;

  const integration = { workspaceId: access.workspaceId, type };
  const secretField = type === "SLACK" ? "webhookUrl" : "apiKey";
  const secret = cleanText(data[secretField]);

  if (!secret) {
    const saved = await prisma.workspaceIntegration.findUnique({ where: { workspaceId_type: integration } });
    if (!decryptCredential(saved?.[secretField] ?? null, integration)) {
      return {
        success: false as const,
        error: type === "SLACK" ? "Enter the webhook URL first." : "Enter the API key first.",
      };
    }
  }

  // Named one by one: the browser decides what is in `data`, and it must not reach other columns.
  const values = {
    isActive: true,
    [secretField]: secret && encryptCredential(secret, integration),
    projectKey: cleanText(data.projectKey),
    teamId: cleanText(data.teamId),
  };

  await prisma.workspaceIntegration.upsert({
    where: { workspaceId_type: integration },
    create: { ...integration, ...values },
    update: values,
  });

  revalidatePath(`/workspace/${workspaceSlug}/settings/integrations`);
  return { success: true as const };
}

export async function deleteIntegrationAction(
  workspaceSlug: string,
  type: IntegrationType
) {
  const access = await authorizeWorkspace(workspaceSlug, "ADMIN");
  if (!access.success) return access;

  await prisma.workspaceIntegration.deleteMany({
    where: { workspaceId: access.workspaceId, type },
  });

  revalidatePath(`/workspace/${workspaceSlug}/settings/integrations`);
  return { success: true as const };
}
