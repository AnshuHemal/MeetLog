"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cleanWord, MAX_WORD_LENGTH, RECOMMENDED_WORDS, WORD_KINDS, type Word, type WordKind } from "@/lib/dictionary/words";
import { saveOrUndo } from "@/lib/save-or-undo";
import { FieldGrid, SettingsForm, SettingsSection } from "../../_components/settings-section";
import { removeWordAction, saveWordAction } from "../actions";

/** From here on, looking for a word takes longer than typing it. */
const SEARCH_FROM = 12;

interface DictionaryProps {
  slug: string;
  initialWords: Word[];
  /** Viewers only read. */
  canEdit: boolean;
}

/** Names and special words whose spelling the AI should use in new transcripts. */
export function Dictionary({ slug, initialWords, canEdit }: DictionaryProps) {
  const [words, setWords] = useState(initialWords);
  const [query, setQuery] = useState("");

  const search = cleanWord(query).toLowerCase();
  const isSearchable = words.length >= SEARCH_FROM;
  const shown = isSearchable && search ? words.filter(({ text }) => text.toLowerCase().includes(search)) : words;

  function remove(word: Word) {
    const index = words.indexOf(word);
    setWords((current) => current.filter(({ id }) => id !== word.id));
    void saveOrUndo(
      () => removeWordAction(slug, word.id),
      () => setWords((current) => current.toSpliced(index, 0, word)),
    );
  }

  return (
    <div className="grid gap-4 p-4 sm:gap-6 sm:p-6">
      {canEdit && (
        <SettingsSection
          order={0}
          icon={<Plus className="size-5" />}
          title="Add a word"
          description="Names and special words that the AI often writes wrong."
        >
          <WordForm slug={slug} onSaved={(word) => setWords((current) => [word, ...current.filter(({ id }) => id !== word.id)])} />
        </SettingsSection>
      )}

      <SettingsSection
        order={1}
        icon={<BookOpen className="size-5" />}
        title={words.length > 0 ? `Your dictionary (${words.length})` : "Your dictionary"}
        description={
          words.length > RECOMMENDED_WORDS
            ? `It works best with up to ${RECOMMENDED_WORDS} words. Remove some that you no longer need.`
            : "The AI uses this spelling when it writes down new recordings."
        }
      >
        {words.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            size="sm"
            className="px-5"
            title="No words yet"
            description={canEdit ? "Start with the people and companies you talk about most." : "Members of this workspace can add some."}
          />
        ) : (
          <div className="space-y-4 p-5 sm:p-6">
            {isSearchable && (
              <div className="relative @xl/card:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search your dictionary"
                  aria-label="Search your dictionary"
                  className="h-11 pl-9 text-base md:h-9 md:text-sm"
                />
              </div>
            )}
            {shown.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No word matches your search.</p>
            ) : (
              <ul className="grid gap-3 @lg/card:grid-cols-2 @3xl/card:grid-cols-3 @6xl/card:grid-cols-4">
                <AnimatePresence initial={false} mode="popLayout">
                  {shown.map((word) => (
                    <motion.li
                      key={word.id}
                      layout="position"
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.18 }}
                      className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-background py-2.5 pl-4 pr-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground wrap-anywhere">{word.text}</p>
                        <p className="text-xs text-muted-foreground">{WORD_KINDS[word.kind]}</p>
                      </div>
                      {canEdit && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => remove(word)}
                          aria-label={`Remove ${word.text}`}
                          className="text-muted-foreground hover:text-destructive pointer-coarse:size-11"
                        >
                          <X />
                        </Button>
                      )}
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </div>
        )}
      </SettingsSection>
    </div>
  );
}

function WordForm({ slug, onSaved }: { slug: string; onSaved: (word: Word) => void }) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<WordKind>("NAME");
  const [isSaving, setIsSaving] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  async function save() {
    setIsSaving(true);
    const result = await saveWordAction(slug, text, kind).catch(() => null);
    setIsSaving(false);
    if (!result?.success) {
      toast.error(result?.error ?? "The word could not be saved. Please check your connection and try again.");
      return;
    }
    onSaved(result.word);
    setText("");
    field.current?.focus(); // Ready for the next one
  }

  return (
    <SettingsForm
      saveLabel="Add"
      canSave={cleanWord(text) !== ""}
      isSaving={isSaving}
      onSave={save}
      hint="Used when Google Gemini writes the transcript. Sarvam AI cannot read it."
    >
      <FieldGrid>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="word">Correct spelling</Label>
          <Input
            ref={field}
            id="word"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={MAX_WORD_LENGTH}
            placeholder="For example Ahaana Deshpande"
            enterKeyHint="done"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="h-11 text-base md:h-9 md:text-sm"
          />
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="word-kind">What is it?</Label>
          <select
            id="word-kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as WordKind)}
            className="h-11 w-full cursor-pointer rounded-md border border-input bg-transparent px-3 text-base text-foreground shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:h-9 md:text-sm dark:bg-input/30"
          >
            {Object.entries(WORD_KINDS).map(([value, label]) => (
              <option key={value} value={value} className="bg-popover text-popover-foreground">
                {label}
              </option>
            ))}
          </select>
        </div>
      </FieldGrid>
    </SettingsForm>
  );
}
