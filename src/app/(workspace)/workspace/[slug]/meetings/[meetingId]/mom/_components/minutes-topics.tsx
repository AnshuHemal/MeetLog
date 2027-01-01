"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { groupByTopic, NO_EXTRAS, type MinutesItem, type Topic } from "@/lib/minutes/sections";
import { EMPTY_ITEM, PointForm } from "./point-form";
import { PointList } from "./point-list";
import { TopicHeading } from "./topic-heading";
import type { MinutesEditor } from "./use-minutes-items";

interface MinutesTopicsProps {
  items: MinutesItem[];
  people: string[];
  /** Null when they can only be read. */
  editor: MinutesEditor | null;
}

/** What was talked about, with a card for each heading. The headings are different in every meeting. */
export function MinutesTopics({ items, people, editor }: MinutesTopicsProps) {
  const [isAdding, setIsAdding] = useState(false);
  const topics = groupByTopic(items);
  const headings = topics.map(({ name }) => name);

  return (
    <>
      {topics.map((topic) => <TopicCard key={topic.name.toLowerCase()} topic={topic} headings={headings} people={people} editor={editor} />)}
      {editor && (
        <section aria-label="New topic" className="@container/section rounded-2xl border border-dashed border-border p-2">
          {isAdding ? (
            <PointForm place="DISCUSSED" focus="topic" headings={headings} people={people} onSave={(values) => editor.add("DISCUSSED", values)} onClose={() => setIsAdding(false)} />
          ) : (
            <Button variant="ghost" onClick={() => setIsAdding(true)} className="h-11 w-full text-muted-foreground">
              <Plus /> Add a topic
            </Button>
          )}
        </section>
      )}
    </>
  );
}

interface TopicCardProps extends Omit<MinutesTopicsProps, "items"> {
  topic: Topic<MinutesItem>;
  /** All of them, to choose from. */
  headings: string[];
}

function TopicCard({ topic: { name, subtopics }, headings, people, editor }: TopicCardProps) {
  const [isAdding, setIsAdding] = useState(false);
  const { topic } = subtopics[0].items[0]; // Null when nobody has given these points a heading
  const direct = subtopics.find((subtopic) => subtopic.name === null);
  const last = subtopics[subtopics.length - 1];

  return (
    <section aria-label={name} className="@container/section rounded-2xl border border-border bg-card p-3 sm:p-4">
      <div className="flex items-center gap-3 py-1 pl-3">
        <TopicHeading topic={topic} isNumbered={direct?.isNumbered ?? null} editor={editor} />
        {editor && !isAdding && (
          <Button variant="ghost" size="sm" aria-label={`Add to ${name}`} onClick={() => setIsAdding(true)} className="h-10 text-muted-foreground md:h-8">
            <Plus /> Add
          </Button>
        )}
      </div>

      {subtopics.map((subtopic) => (
        <div key={subtopic.name?.toLowerCase() ?? ""} className="mt-2">
          {subtopic.name && (
            <div className="flex pl-3 pt-1">
              <TopicHeading topic={topic} subtopic={subtopic.name} isNumbered={subtopic.isNumbered} editor={editor} />
            </div>
          )}
          <PointList items={subtopic.items} mark={subtopic.isNumbered ? "number" : "dot"} people={people} editor={editor} />
        </div>
      ))}

      {editor && isAdding && (
        <div className="mt-2">
          <PointForm
            place="DISCUSSED"
            start={{ ...EMPTY_ITEM, ...NO_EXTRAS, topic, subtopic: last.name, isStep: last.isNumbered }}
            headings={headings}
            people={people}
            onSave={(values) => editor.add("DISCUSSED", values)}
            onClose={() => setIsAdding(false)}
          />
        </div>
      )}
    </section>
  );
}
