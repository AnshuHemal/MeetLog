"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MAX_POINT_LENGTH, type MinutesPlace } from "@/lib/minutes/types";
import { MAX_ASSIGNEE_LENGTH } from "@/lib/tasks/types";
import { hasOwner, type MinutesItem } from "@/lib/minutes/sections";
import type { ItemValues } from "./use-minutes-items";

export type FormField = "text" | "owner";

interface PointFormProps {
  place: MinutesPlace;
  /** The line to change. Without it, new ones are written, one after the other. */
  item?: MinutesItem;
  /** Where the cursor starts. */
  focus?: FormField;
  hint?: string;
  /** Names to choose from. */
  people: string[];
  /** True when it was saved. */
  onSave: (values: ItemValues) => Promise<boolean>;
  onClose: () => void;
}

const EMPTY: ItemValues = { text: "", ownerName: null, dueDate: null };

/** Takes the place of a line while it is being changed. */
export function PointForm({ place, item, focus = "text", hint, people, onSave, onClose }: PointFormProps) {
  const id = useId();
  const [values, setValues] = useState<ItemValues>(item ?? EMPTY);
  const [isSaving, setIsSaving] = useState(false);
  const change = (changes: Partial<ItemValues>) => setValues((current) => ({ ...current, ...changes }));
  const canSave = values.text.trim() !== "" && !isSaving;

  async function save() {
    if (!canSave) return;
    setIsSaving(true);
    const isSaved = await onSave({ ...values, ownerName: values.ownerName?.trim() || null });
    setIsSaving(false);
    if (!isSaved) return; // What was written stays here, to try again
    if (item) return onClose();
    setValues(EMPTY);
    document.getElementById(`${id}-text`)?.focus();
  }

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
      <Textarea
        id={`${id}-text`}
        aria-label="Text"
        autoFocus={focus === "text"}
        value={values.text}
        onChange={(event) => change({ text: event.target.value })}
        onFocus={(event) => event.target.setSelectionRange(event.target.value.length, event.target.value.length)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void save();
        }}
        maxLength={MAX_POINT_LENGTH}
        rows={2}
        className="max-h-60 min-h-0 text-base md:text-sm"
      />
      {hasOwner(place) && (
        <div className="grid gap-3 @md/section:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor={`${id}-owner`} className="block text-xs font-medium text-muted-foreground">Owner</label>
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
              <label htmlFor={`${id}-due`} className="block text-xs font-medium text-muted-foreground">Due date</label>
              <Input
                id={`${id}-due`}
                type="date"
                value={values.dueDate ?? ""}
                onChange={(event) => change({ dueDate: event.target.value || null })}
                className={`${field} block dark:scheme-dark`}
              />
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
