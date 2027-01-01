"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MAX_POINT_LENGTH, MAX_TOPIC_LENGTH, type MinutesPlace } from "@/lib/minutes/types";
import { MAX_ASSIGNEE_LENGTH, MAX_DUE_TEXT_LENGTH } from "@/lib/tasks/types";
import { hasOwner, NO_EXTRAS, type MinutesItem } from "@/lib/minutes/sections";
import { hasLead } from "./point-text";
import type { ItemValues } from "./use-minutes-items";

export type FormField = "text" | "owner" | "topic";

interface PointFormProps {
  place: MinutesPlace;
  /** The line to change. Without it, new ones are written, one after the other. */
  item?: MinutesItem;
  /** What a new line begins with. */
  start?: ItemValues;
  /** Where the cursor starts. */
  focus?: FormField;
  hint?: string;
  /** Names to choose from. */
  people: string[];
  /** Headings to choose from, only for "Topics". */
  headings?: string[];
  /** True when it was saved. */
  onSave: (values: ItemValues) => Promise<boolean>;
  onClose: () => void;
}

export const EMPTY_ITEM: ItemValues = { ...NO_EXTRAS, text: "", ownerName: null, dueDate: null, dueText: null };

/** Takes the place of a line while it is being changed. */
export function PointForm({ place, item, start = EMPTY_ITEM, focus = "text", hint, people, headings = [], onSave, onClose }: PointFormProps) {
  const id = useId();
  const [values, setValues] = useState<ItemValues>(item ?? start);
  const [isSaving, setIsSaving] = useState(false);
  const change = (changes: Partial<ItemValues>) => setValues((current) => ({ ...current, ...changes }));
  const canSave = values.text.trim() !== "" && !isSaving;

  async function save() {
    if (!canSave) return;
    setIsSaving(true);
    const isSaved = await onSave({ ...values, ownerName: values.ownerName?.trim() || null, dueText: values.dueText?.trim() || null });
    setIsSaving(false);
    if (!isSaved) return; // What was written stays here, to try again
    if (item) return onClose();
    setValues(({ topic, subtopic, isStep }) => ({ ...EMPTY_ITEM, topic, subtopic, isStep })); // The next one often has the same heading
    document.getElementById(`${id}-text`)?.focus();
  }

  const label = "block text-xs font-medium text-muted-foreground";
  const field = "h-11 text-base md:h-9 md:text-sm";
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      className="space-y-3 rounded-xl border border-primary/40 bg-background p-3"
    >
      {hint && <p className="text-sm text-amber-700 dark:text-amber-400">{hint}</p>}
      {place === "DISCUSSED" && (
        <div className="grid gap-3 @md/section:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor={`${id}-topic`} className={label}>Heading</label>
            <Input id={`${id}-topic`} autoFocus={focus === "topic"} value={values.topic ?? ""} list={`${id}-topics`} maxLength={MAX_TOPIC_LENGTH} autoComplete="off" placeholder="Such as Requirements" onChange={(event) => change({ topic: event.target.value || null })} className={field} />
            <datalist id={`${id}-topics`}>{headings.map((name) => <option key={name} value={name} />)}</datalist>
          </div>
          <div className="space-y-1.5">
            <label htmlFor={`${id}-subtopic`} className={label}>Heading below it (optional)</label>
            <Input id={`${id}-subtopic`} value={values.subtopic ?? ""} maxLength={MAX_TOPIC_LENGTH} autoComplete="off" onChange={(event) => change({ subtopic: event.target.value || null })} className={field} />
          </div>
        </div>
      )}
      <Textarea
        id={`${id}-text`}
        aria-label="Text"
        autoFocus={focus === "text"}
        value={values.text}
        onChange={(event) => change({ text: event.target.value })}
        onFocus={(event) => event.target.setSelectionRange(event.target.value.length, event.target.value.length)}
        onKeyDown={(event) => {
          // The keyboard of a phone has no other way to begin a new line
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || window.matchMedia("(pointer: coarse)").matches) return;
          event.preventDefault();
          void save();
        }}
        maxLength={MAX_POINT_LENGTH}
        rows={2}
        className="max-h-60 min-h-0 text-base md:text-sm"
      />
      {hasLead(place) && <p className="text-xs text-muted-foreground">If more text follows, the first sentence is bold. A new line that begins with “- ” becomes a point of its own below.</p>}
      {hasOwner(place) && (
        <div className="grid gap-3 @md/section:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor={`${id}-owner`} className={label}>Owner</label>
            <Input
              id={`${id}-owner`}
              autoFocus={focus === "owner"}
              value={values.ownerName ?? ""}
              onChange={(event) => change({ ownerName: event.target.value })}
              list={`${id}-people`}
              maxLength={MAX_ASSIGNEE_LENGTH}
              autoComplete="off"
              placeholder="Not named"
              className={field}
            />
            <datalist id={`${id}-people`}>{people.map((name) => <option key={name} value={name} />)}</datalist>
          </div>
          {place === "ACTION" && (
            <div className="space-y-1.5">
              <label htmlFor={`${id}-due`} className={label}>Due date</label>
              <Input
                id={`${id}-due`}
                type="date"
                value={values.dueDate ?? ""}
                onChange={(event) => change({ dueDate: event.target.value || null })}
                className={`${field} block dark:scheme-dark`}
              />
            </div>
          )}
          {place === "ACTION" && (
            <div className="space-y-1.5 @md/section:col-start-2">
              <label htmlFor={`${id}-due-text`} className={label}>Due, in words (optional)</label>
              <Input id={`${id}-due-text`} value={values.dueText ?? ""} maxLength={MAX_DUE_TEXT_LENGTH} autoComplete="off" placeholder="Such as Before the launch" onChange={(event) => change({ dueText: event.target.value || null })} className={field} />
            </div>
          )}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onClose} className="h-10 md:h-8">{item ? "Cancel" : "Close"}</Button>
        <Button type="submit" size="sm" disabled={!canSave} className="h-10 md:h-8">
          {isSaving && <Loader2 className="animate-spin" />} {item ? "Save" : "Add"}
        </Button>
      </div>
    </form>
  );
}
