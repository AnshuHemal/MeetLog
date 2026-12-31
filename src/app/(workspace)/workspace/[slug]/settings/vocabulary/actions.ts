"use server";

import { revalidatePath } from "next/cache";
import { authorizeWorkspace } from "@/lib/access";
import { toWord } from "@/lib/dictionary/server";
import { cleanWord, isWordKind, MAX_WORD_LENGTH, MAX_WORDS } from "@/lib/dictionary/words";
import { prisma } from "@/lib/prisma";

/** Adds a word. When it is there in another spelling, the new spelling replaces it. */
export async function saveWordAction(workspaceSlug: string, text: string, kind: string) {
  const access = await authorizeWorkspace(workspaceSlug, "MEMBER");
  if (!access.success) return access;

  const term = cleanWord(text);
  if (!term) return { success: false as const, error: "Please enter a word." };
  if (term.length > MAX_WORD_LENGTH) return { success: false as const, error: `A word can have up to ${MAX_WORD_LENGTH} characters.` };

  const { workspaceId } = access;
  const data = { term, category: isWordKind(kind) ? kind : "TECH" };
  try {
    const existing = await prisma.workspaceVocabulary.findFirst({
      where: { workspaceId, term: { equals: term, mode: "insensitive" } },
      select: { id: true },
    });
    if (!existing && (await prisma.workspaceVocabulary.count({ where: { workspaceId } })) >= MAX_WORDS) {
      return { success: false as const, error: `The dictionary is full with ${MAX_WORDS} words. Remove some that you no longer need.` };
    }
    const row = existing
      ? await prisma.workspaceVocabulary.update({ where: { id: existing.id }, data })
      : await prisma.workspaceVocabulary.create({ data: { ...data, workspaceId } });

    revalidatePath(`/workspace/${workspaceSlug}/settings/vocabulary`);
    return { success: true as const, word: toWord(row) };
  } catch (error) {
    console.error("saveWordAction Error:", error);
    return { success: false as const, error: "The word could not be saved. Please try again." };
  }
}

export async function removeWordAction(workspaceSlug: string, wordId: string) {
  const access = await authorizeWorkspace(workspaceSlug, "MEMBER");
  if (!access.success) return access;

  try {
    // Removing a word that is already gone is fine
    await prisma.workspaceVocabulary.deleteMany({ where: { id: String(wordId), workspaceId: access.workspaceId } });
    revalidatePath(`/workspace/${workspaceSlug}/settings/vocabulary`);
    return { success: true as const };
  } catch (error) {
    console.error("removeWordAction Error:", error);
    return { success: false as const, error: "The word could not be removed. Please try again." };
  }
}
