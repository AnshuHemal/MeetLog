"use server";

import { prisma } from "@/lib/prisma";
import { authorizeWorkspace } from "@/lib/access";
import { revalidatePath } from "next/cache";

export interface VocabularyItem {
  id: string;
  term: string;
  category: string | null;
  createdAt: string;
}

export interface SpeakerProfileItem {
  speakerId: string;
  displayName: string;
  totalMeetingsCount: number;
}

export async function getWorkspaceVocabularyAction(workspaceSlug: string) {
  try {
    const access = await authorizeWorkspace(workspaceSlug, "VIEWER");
    if (!access.success) return access;

    const terms = await prisma.workspaceVocabulary.findMany({
      where: { workspaceId: access.workspaceId },
      orderBy: { createdAt: "desc" },
    });

    const items: VocabularyItem[] = terms.map((t) => ({
      id: t.id,
      term: t.term,
      category: t.category,
      createdAt: t.createdAt.toISOString(),
    }));

    return { success: true, terms: items };
  } catch (error: any) {
    console.error("getWorkspaceVocabularyAction Error:", error);
    return { success: false, error: error?.message || "Failed to fetch vocabulary." };
  }
}

export async function addWorkspaceVocabularyTermAction(
  workspaceSlug: string,
  term: string,
  category?: string
) {
  try {
    const access = await authorizeWorkspace(workspaceSlug, "MEMBER");
    if (!access.success) return access;

    const cleanTerm = term.trim();
    if (!cleanTerm) return { success: false, error: "Term cannot be empty." };

    const saved = await prisma.workspaceVocabulary.upsert({
      where: {
        workspaceId_term: {
          workspaceId: access.workspaceId,
          term: cleanTerm,
        },
      },
      update: {
        category: category || "TECH",
      },
      create: {
        workspaceId: access.workspaceId,
        term: cleanTerm,
        category: category || "TECH",
      },
    });

    revalidatePath(`/workspace/${workspaceSlug}/settings/vocabulary`);
    return { success: true, id: saved.id };
  } catch (error: any) {
    console.error("addWorkspaceVocabularyTermAction Error:", error);
    return { success: false, error: error?.message || "Failed to add term." };
  }
}

export async function deleteWorkspaceVocabularyTermAction(
  workspaceSlug: string,
  vocabularyId: string
) {
  try {
    const access = await authorizeWorkspace(workspaceSlug, "MEMBER");
    if (!access.success) return access;

    await prisma.workspaceVocabulary.delete({
      where: { id: vocabularyId, workspaceId: access.workspaceId },
    });

    revalidatePath(`/workspace/${workspaceSlug}/settings/vocabulary`);
    return { success: true };
  } catch (error: any) {
    console.error("deleteWorkspaceVocabularyTermAction Error:", error);
    return { success: false, error: error?.message || "Failed to delete term." };
  }
}

export async function getWorkspaceSpeakerProfilesAction(workspaceSlug: string) {
  try {
    const access = await authorizeWorkspace(workspaceSlug, "VIEWER");
    if (!access.success) return access;

    const labels = await prisma.speakerLabel.findMany({
      where: { meeting: { workspaceId: access.workspaceId } },
    });

    const profilesMap: Record<string, { displayName: string; meetingsSet: Set<string> }> = {};

    labels.forEach((lbl) => {
      if (!profilesMap[lbl.speakerId]) {
        profilesMap[lbl.speakerId] = { displayName: lbl.displayName, meetingsSet: new Set() };
      }
      profilesMap[lbl.speakerId].displayName = lbl.displayName;
      profilesMap[lbl.speakerId].meetingsSet.add(lbl.meetingId);
    });

    const profiles: SpeakerProfileItem[] = Object.keys(profilesMap).map((speakerId) => ({
      speakerId,
      displayName: profilesMap[speakerId].displayName,
      totalMeetingsCount: profilesMap[speakerId].meetingsSet.size,
    }));

    return { success: true, profiles };
  } catch (error: any) {
    console.error("getWorkspaceSpeakerProfilesAction Error:", error);
    return { success: false, error: error?.message || "Failed to fetch speaker profiles." };
  }
}

export async function globalRenameSpeakerAction(
  workspaceSlug: string,
  speakerId: string,
  newDisplayName: string
) {
  try {
    const access = await authorizeWorkspace(workspaceSlug, "MEMBER");
    if (!access.success) return access;

    const cleanName = newDisplayName.trim();
    if (!cleanName) return { success: false, error: "Display name cannot be empty." };

    await prisma.speakerLabel.updateMany({
      where: {
        meeting: { workspaceId: access.workspaceId },
        speakerId: speakerId,
      },
      data: {
        displayName: cleanName,
      },
    });

    revalidatePath(`/workspace/${workspaceSlug}`);
    return { success: true };
  } catch (error: any) {
    console.error("globalRenameSpeakerAction Error:", error);
    return { success: false, error: error?.message || "Failed to rename speaker globally." };
  }
}
