import type { WorkspaceVocabulary } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { isWordKind, MAX_WORDS, type Word } from "./words";

export const toWord = ({ id, term, category }: Pick<WorkspaceVocabulary, "id" | "term" | "category">): Word => ({
  id,
  text: term,
  kind: isWordKind(category) ? category : "TECH",
});

/** The words of a workspace, newest first. */
export async function loadWords(workspaceId: string): Promise<Word[]> {
  const rows = await prisma.workspaceVocabulary.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
    take: MAX_WORDS,
  });
  return rows.map(toWord);
}
