"use client";

import { useState } from "react";
import { ArrowUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_QUESTION_LENGTH } from "@/lib/chat/types";

interface ChatComposerProps {
  placeholder: string;
  isBusy: boolean;
  onAsk: (question: string) => void;
}

/** Enter sends, Shift+Enter starts a new line. The next question can be written while the AI answers. */
export function ChatComposer({ placeholder, isBusy, onAsk }: ChatComposerProps) {
  const [text, setText] = useState("");
  const question = text.trim();

  function submit() {
    if (!question || isBusy) return;
    onAsk(question);
    setText("");
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="relative"
    >
      <Textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          // While a word is being composed, as in Hindi or Japanese, Enter belongs to the keyboard.
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          submit();
        }}
        rows={1}
        maxLength={MAX_QUESTION_LENGTH}
        enterKeyHint="send"
        aria-label="Your question"
        placeholder={placeholder}
        className="max-h-40 min-h-12 resize-none rounded-3xl border-border bg-card py-3 pl-4 pr-14 text-base leading-6 shadow-md dark:bg-card md:text-[15px]"
      />
      <Button type="submit" size="icon" disabled={!question || isBusy} aria-label="Send" className="absolute bottom-1.5 right-1.5 rounded-full">
        {isBusy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4.5" />}
      </Button>
    </form>
  );
}
