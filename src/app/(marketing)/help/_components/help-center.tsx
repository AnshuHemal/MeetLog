"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Search, SearchX, X } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HELP_TOPICS, type HelpQuestion } from "./help-topics";

/** True when every word of the search appears somewhere in the question or its answer. */
function matches({ question, answer, steps = [] }: HelpQuestion, words: string[]): boolean {
  const text = [question, answer, ...steps].join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

export function HelpCenter() {
  const [query, setQuery] = useState("");
  const search = useDeferredValue(query.trim().toLowerCase());

  const topics = useMemo(() => {
    if (!search) return HELP_TOPICS;
    const words = search.split(/\s+/);
    return HELP_TOPICS.map((topic) => ({
      ...topic,
      questions: topic.questions.filter((question) => matches(question, words)),
    })).filter(({ questions }) => questions.length > 0);
  }, [search]);

  const resultCount = topics.reduce((total, { questions }) => total + questions.length, 0);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
      <div role="search" className="relative -mt-6">
        <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          enterKeyHint="search"
          aria-label="Search the help"
          placeholder="Search for an answer"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-12 rounded-2xl border-border bg-card pl-11 pr-12 text-base shadow-lg dark:bg-card md:text-sm [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <Button type="button" variant="ghost" size="icon" aria-label="Clear search" onClick={() => setQuery("")} className="absolute right-1.5 top-1.5 rounded-xl text-muted-foreground">
            <X className="size-4" />
          </Button>
        )}
      </div>
      <p role="status" className="sr-only">
        {search ? `${resultCount} ${resultCount === 1 ? "answer" : "answers"} found` : ""}
      </p>

      <div className="space-y-8 py-10 sm:py-12">
        <AnimatePresence mode="popLayout" initial={false}>
          {topics.map(({ id, title, icon: Icon, questions }) => (
            <motion.section
              key={id}
              layout="position"
              id={id}
              aria-labelledby={`${id}-title`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.25, 0.1, 0.25, 1] }}
              className="scroll-mt-24"
            >
              <h2 id={`${id}-title`} className="mb-3 flex items-center gap-2.5 text-base font-bold text-foreground">
                <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-4" />
                </span>
                {title}
              </h2>
              <Accordion type="multiple" className="overflow-hidden rounded-2xl border border-border bg-card">
                {questions.map(({ question, answer, steps }) => (
                  <AccordionItem key={question} value={question}>
                    <AccordionTrigger className="min-h-12 items-center rounded-none px-4 text-[15px] hover:bg-muted/50 hover:no-underline focus-visible:ring-inset [&>svg]:translate-y-0">
                      {question}
                    </AccordionTrigger>
                    <AccordionContent className="px-4 text-[15px] leading-7 text-muted-foreground">
                      <p>{answer}</p>
                      {steps && (
                        <ol className="mt-3 space-y-2">
                          {steps.map((step, index) => (
                            <li key={step} className="flex gap-3">
                              <span aria-hidden className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                                {index + 1}
                              </span>
                              {step}
                            </li>
                          ))}
                        </ol>
                      )}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </motion.section>
          ))}

          {topics.length === 0 && (
            <motion.div
              key="no-results"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-12 text-center"
            >
              <SearchX className="size-8 text-muted-foreground" />
              <p className="mt-3 text-sm font-semibold text-foreground">No answer found</p>
              <p className="mt-1 text-sm text-muted-foreground">Try fewer or different words.</p>
              <Button variant="outline" size="sm" onClick={() => setQuery("")} className="mt-4">
                Show all answers
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
