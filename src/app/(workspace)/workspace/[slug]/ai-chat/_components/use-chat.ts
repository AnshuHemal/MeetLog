import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatEvent, ChatMessage, Citation } from "@/lib/workspace-chat/types";
import { clearChatAction, loadChatAction } from "../actions";

/** The server stops working on an answer after about this long. */
const ANSWER_TIMEOUT_MS = 180_000;
const RECOVERY_INTERVAL_MS = 3000;

/** The question that is being answered right now. */
export interface PendingAnswer {
  question: string;
  status: string;
  text: string;
  citations: Citation[];
}

export interface FailedQuestion {
  question: string;
  error: string;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let unread = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (unread + decoder.decode(value, { stream: true })).split("\n");
    unread = lines.pop() ?? "";
    for (const line of lines) if (line) yield JSON.parse(line);
  }
}

/** Splits off a question at the end that has no answer yet: the page was closed while it was answered. */
function splitUnanswered(messages: ChatMessage[]): [ChatMessage[], ChatMessage | null] {
  const last = messages.at(-1);
  return last?.sender === "user" ? [messages.slice(0, -1), last] : [messages, null];
}

export function useChat(workspaceSlug: string, initialMessages: ChatMessage[]) {
  const [[initialAnswered, unanswered]] = useState(() => splitUnanswered(initialMessages));
  const [messages, setMessages] = useState(initialAnswered);
  const [pending, setPending] = useState<PendingAnswer | null>(
    unanswered && { question: unanswered.text, status: "Getting your answer", text: "", citations: [] },
  );
  const [failed, setFailed] = useState<FailedQuestion | null>(null);
  const isMounted = useRef(true);

  const fail = useCallback((question: string, error: string) => {
    setPending(null);
    setFailed({ question, error });
  }, []);

  /** The connection is gone, but the server goes on working. Looks for the answer until it is there. */
  const recover = useCallback(
    async (question: string, askedAt: number) => {
      for (;;) {
        const result = await loadChatAction(workspaceSlug).catch(() => null);
        if (!isMounted.current) return;
        if (result && !result.success) return fail(question, result.error);
        if (result) {
          const [answered, open] = splitUnanswered(result.messages);
          if (!open) {
            setMessages(answered);
            if (answered.at(-2)?.text === question) return setPending(null);
            return fail(question, "The connection was lost. Please try again.");
          }
        }
        if (Date.now() - askedAt > ANSWER_TIMEOUT_MS) break;
        await wait(RECOVERY_INTERVAL_MS);
        if (!isMounted.current) return;
      }
      fail(question, navigator.onLine ? "This took too long. Please try again." : "You are offline.");
    },
    [workspaceSlug, fail],
  );

  useEffect(() => {
    isMounted.current = true;
    const timer = unanswered && setTimeout(() => recover(unanswered.text, Date.parse(unanswered.createdAt)));
    return () => {
      isMounted.current = false;
      if (timer) clearTimeout(timer);
    };
  }, [unanswered, recover]);

  async function ask(question: string) {
    const askedAt = Date.now();
    setFailed(null);
    setPending({ question, status: "Looking through your meetings", text: "", citations: [] });

    try {
      const response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceSlug)}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
      if (!response.ok || !response.body) {
        const { error } = await response.json().catch(() => ({ error: null }));
        return fail(question, error ?? "Something went wrong. Please try again.");
      }

      for await (const event of readEvents(response.body)) {
        if (event.type === "done") {
          setMessages((previous) => [...previous, event.question, event.answer]);
          return setPending(null);
        }
        if (event.type === "error") return fail(question, event.error);
        setPending((current) => current && applyEvent(current, event));
      }
    } catch (error) {
      console.warn("The connection to the chat was lost:", error);
    }
    if (!isMounted.current) return;
    setPending({ question, status: "Reconnecting", text: "", citations: [] });
    await recover(question, askedAt);
  }

  /** Returns an error message, or null when everything is gone. */
  async function clear(): Promise<string | null> {
    const result = await clearChatAction(workspaceSlug).catch(() => null);
    if (!result?.success) return result?.error ?? "The chat could not be cleared. Please try again.";
    setMessages([]);
    setFailed(null);
    return null;
  }

  return { messages, pending, failed, ask, clear };
}

function applyEvent(current: PendingAnswer, event: Exclude<ChatEvent, { type: "done" | "error" }>): PendingAnswer {
  switch (event.type) {
    case "status":
      return { ...current, status: event.text };
    case "text":
      return { ...current, text: current.text + event.text, citations: [...current.citations, ...event.citations] };
    case "restart":
      return { ...current, text: "", citations: [] };
  }
}
