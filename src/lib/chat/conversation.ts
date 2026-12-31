import { prisma } from "@/lib/prisma";
import type { GeminiTurn } from "@/lib/gemini-stream";
import { CITATION_MARKER, type ChatMessage, type Citation } from "@/lib/chat/types";

/**
 * The conversation one person has with the AI, about all meetings of a workspace or about a
 * single one. It is private to that person: mixing several people would confuse both them and
 * the AI.
 */
export interface ConversationOwner {
  workspaceId: string;
  userId: string;
  /** Null for the chat about the whole workspace. */
  meetingId: string | null;
}

const MAX_SHOWN = 100;
const MAX_REMEMBERED = 10;
const MAX_REMEMBERED_LENGTH = 3000;
const MAX_QUESTIONS_PER_MINUTE = 10;

type Row = { id: string; sender: string; text: string; citations: string | null; createdAt: Date };


function toMessage({ id, sender, text, citations, createdAt }: Row): ChatMessage {
  let parsed: Citation[] = [];
  try {
    if (citations) parsed = JSON.parse(citations);
  } catch {
    console.warn(`[CHAT] The sources of message ${id} cannot be read.`);
  }
  return { id, sender: sender === "user" ? "user" : "ai", text, citations: parsed, createdAt: createdAt.toISOString() };
}

export async function loadConversation(owner: ConversationOwner): Promise<ChatMessage[]> {
  const { workspaceId, userId, meetingId } = owner;
  const rows = await prisma.aIChatMessage.findMany({
    // Older answers inside a meeting were saved without the person they were for.
    where: { workspaceId, meetingId, OR: [{ userId }, { userId: null, sender: "ai" }] },
    orderBy: { createdAt: "desc" },
    take: MAX_SHOWN,
  });
  const messages = rows
    .reverse()
    .map(toMessage)
    // An answer belongs to the question before it. Without one, it was for somebody else.
    .filter(({ sender }, index, all) => sender === "user" || all[index - 1]?.sender === "user");

  // Sources show the current title of their meeting. What was said in a deleted one must not live on.
  const meetingIds = [...new Set(messages.flatMap(({ citations }) => citations.map(({ meetingId }) => meetingId)))];
  const existing = await prisma.meeting.findMany({
    where: { id: { in: meetingIds }, workspaceId: owner.workspaceId },
    select: { id: true, title: true },
  });
  const titles = new Map(existing.map(({ id, title }) => [id, title]));
  return messages.map((message) => ({
    ...message,
    citations: message.citations.map((citation) => {
      const meetingTitle = titles.get(citation.meetingId);
      return meetingTitle === undefined
        ? { ...citation, meetingId: "", speakerName: "", snippet: "" }
        : { ...citation, meetingTitle };
    }),
  }));
}

export async function clearConversation(owner: ConversationOwner): Promise<void> {
  const shown = await loadConversation(owner);
  await prisma.aIChatMessage.deleteMany({ where: { OR: [owner, { id: { in: shown.map(({ id }) => id) } }] } });
}

/** Counts the questions in all chats of the workspace together, because they share its AI keys. */
export async function isAskingTooFast({ workspaceId, userId }: ConversationOwner): Promise<boolean> {
  const questions = await prisma.aIChatMessage.count({
    where: { workspaceId, userId, sender: "user", createdAt: { gt: new Date(Date.now() - 60_000) } },
  });
  return questions >= MAX_QUESTIONS_PER_MINUTE;
}

/** The last messages for the AI, and the meetings they were about, the latest first. */
export async function recallConversation(
  owner: ConversationOwner,
): Promise<{ history: GeminiTurn[]; recentMeetingIds: string[] }> {
  const messages = (await loadConversation(owner)).slice(-MAX_REMEMBERED);
  const answered = messages.filter(({ sender }, index) => sender === "ai" || messages[index + 1]?.sender === "ai");

  return {
    history: answered.map(({ sender, text, citations }) => ({
      role: sender === "user" ? "user" : "model",
      text: withReadableSources(text, citations).slice(0, MAX_REMEMBERED_LENGTH),
    })),
    recentMeetingIds: [...answered].reverse().flatMap(({ citations }) => citations.map(({ meetingId }) => meetingId)).filter(Boolean),
  };
}

/** Meetings are numbered anew for every question, so old answers name them by title. */
function withReadableSources(text: string, citations: Citation[]): string {
  return text.replace(CITATION_MARKER, (_, number: string) => {
    const citation = citations[Number(number) - 1];
    return citation ? ` (source: ${[citation.meetingTitle, citation.timestampFormatted].filter(Boolean).join(", ")})` : "";
  });
}

export async function saveQuestion(owner: ConversationOwner, text: string): Promise<ChatMessage> {
  // A question that never got an answer, because the server was stopped halfway, is asked again.
  const last = await prisma.aIChatMessage.findFirst({ where: { ...owner }, orderBy: { createdAt: "desc" } });
  if (last?.sender === "user" && last.text === text) await deleteQuestion(last.id);

  return toMessage(await prisma.aIChatMessage.create({ data: { ...owner, sender: "user", text } }));
}

export async function saveAnswer(owner: ConversationOwner, text: string, citations: Citation[]): Promise<ChatMessage> {
  return toMessage(
    await prisma.aIChatMessage.create({
      data: { ...owner, sender: "ai", text, citations: citations.length > 0 ? JSON.stringify(citations) : null },
    }),
  );
}

export async function deleteQuestion(id: string): Promise<void> {
  await prisma.aIChatMessage.deleteMany({ where: { id } });
}
