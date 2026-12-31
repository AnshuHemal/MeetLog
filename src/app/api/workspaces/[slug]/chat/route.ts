import { after, NextResponse, type NextRequest } from "next/server";
import { authorizeWorkspace } from "@/lib/access";
import { answerQuestion } from "@/lib/workspace-chat/answer-question";
import { isAskingTooFast } from "@/lib/workspace-chat/conversation";
import { MAX_QUESTION_LENGTH, type ChatEvent } from "@/lib/workspace-chat/types";

export const maxDuration = 180;

interface RouteParams {
  params: Promise<{ slug: string }>;
}

/** Answers a question about the workspace's meetings. Sends one ChatEvent per line. */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const { slug } = await params;
  const access = await authorizeWorkspace(slug, "VIEWER");
  if (!access.success) return NextResponse.json({ error: access.error }, { status: 403 });

  const body = await request.json().catch(() => null);
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question || question.length > MAX_QUESTION_LENGTH) {
    return NextResponse.json({ error: `Write a question of up to ${MAX_QUESTION_LENGTH} characters.` }, { status: 400 });
  }

  const owner = { workspaceId: access.workspaceId, userId: access.user.id };
  if (await isAskingTooFast(owner)) {
    return NextResponse.json({ error: "That was a lot of questions. Please wait a minute." }, { status: 429 });
  }

  const encoder = new TextEncoder();
  let isConnected = true;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: ChatEvent) => {
        if (isConnected) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      const work = answerQuestion({ ...owner, question, timeZone: String(body.timeZone ?? "UTC"), send }).finally(() => {
        if (isConnected) controller.close();
      });
      // A locked phone drops the connection. The answer is finished and saved anyway.
      after(() => work);
    },
    cancel() {
      isConnected = false;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform", // Compression would hold back the first words
      "X-Accel-Buffering": "no",
    },
  });
}
