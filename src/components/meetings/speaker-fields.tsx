"use client";

import { useState } from "react";
import { ChevronDown, Loader2, Play, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { suggestSpeakerNamesAction } from "@/lib/meeting-details/actions";
import type { NameSuggestion, VoiceSample } from "@/lib/meeting-details/types";
import { cn, pluralize } from "@/lib/utils";
import { PersonLine, type PersonDraft } from "./person-line";
import { findNamesake, getDisplayName, mergeDrafts, nameDraft, type SpeakerDraft } from "./speaker-drafts";

interface SpeakerFieldsProps {
  meetingId: string;
  drafts: SpeakerDraft[];
  onChange: (update: (drafts: SpeakerDraft[]) => SpeakerDraft[]) => void;
  /** Somebody who is known brings their company along. */
  fillIn: <T extends PersonDraft>(person: T, changes: Partial<PersonDraft>) => T;
  samples: Record<string, VoiceSample>;
  lists: { people: string; companies: string };
  onPlay: (seconds: number) => void;
}

/** Everybody who can be heard. Voices of the same person are put together here, and names come from the conversation. */
export function SpeakerFields({ meetingId, drafts, onChange, fillIn, samples, lists, onPlay }: SpeakerFieldsProps) {
  const [suggestions, setSuggestions] = useState<NameSuggestion[] | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const people = drafts.filter(({ into, isBrief }) => !into && !isBrief);
  const brief = drafts.filter(({ into, isBrief }) => !into && isBrief);
  const open = (suggestions ?? []).filter(({ speakerId }) => drafts.some((draft) => draft.speakerId === speakerId && !draft.into && !draft.name.trim()));

  const change = (speakerId: string, changes: Partial<PersonDraft>) => onChange((all) => all.map((draft) => (draft.speakerId === speakerId ? fillIn(draft, changes) : draft)));
  const merge = (speakerId: string, into: string) => onChange((all) => mergeDrafts(all, speakerId, into));
  const separate = (speakerId: string) => onChange((all) => all.map((draft) => (draft.speakerId === speakerId ? { ...draft, into: null } : draft)));
  const listAsPerson = (speakerId: string) => onChange((all) => all.map((draft) => (draft.speakerId === speakerId ? { ...draft, isBrief: false } : draft)));
  const accept = (accepted: NameSuggestion[]) =>
    onChange((all) =>
      accepted.reduce((drafts, { speakerId, name }) => {
        const draft = drafts.find((other) => other.speakerId === speakerId);
        return draft ? nameDraft(drafts, fillIn(draft, { name })) : drafts;
      }, all),
    );

  async function ask() {
    setIsAsking(true);
    setError(null);
    const result = await suggestSpeakerNamesAction(meetingId).catch(() => null);
    setIsAsking(false);
    if (result?.success) setSuggestions(result.suggestions);
    else setError(result?.error ?? "No names could be suggested. Please check your connection and try again.");
  }

  const renderSuggestion = ({ speakerId }: SpeakerDraft) => {
    const suggestion = open.find((other) => other.speakerId === speakerId);
    return suggestion && <Suggestion suggestion={suggestion} onAccept={() => accept([suggestion])} onPlay={onPlay} />;
  };
  const renderPlay = (draft: SpeakerDraft) => <PlayVoice name={getDisplayName(draft)} sample={samples[draft.speakerId]} onPlay={onPlay} />;

  return (
    <fieldset className="min-w-0 space-y-4">
      <legend className="sr-only">Who spoke</legend>
      <div className="flex flex-wrap items-center gap-2">
        <p aria-hidden className="min-w-0 flex-1 text-sm font-semibold text-foreground">Who spoke</p>
        {open.length > 1 && (
          <Button type="button" variant="ghost" size="sm" onClick={() => accept(open)} className="h-10 text-primary md:h-8">
            Use all {open.length}
          </Button>
        )}
        {drafts.some(({ into, name }) => !into && !name.trim()) && (
          <Button type="button" variant="outline" size="sm" disabled={isAsking} onClick={() => void ask()} className="h-10 md:h-8">
            {isAsking ? <Loader2 className="animate-spin" /> : <Sparkles />} {isAsking ? "Listening for names" : "Suggest names"}
          </Button>
        )}
      </div>
      <p role="status" className={cn("text-sm text-muted-foreground", suggestions?.length !== 0 && "sr-only")}>
        {suggestions && (suggestions.length === 0 ? "No names can be heard clearly enough. Play a voice to recognize it." : `${pluralize(suggestions.length, "name")} suggested.`)}
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {people.map((draft) => {
        const parts = drafts.filter(({ into }) => into === draft.speakerId);
        const namesake = findNamesake(people, draft);
        const sample = samples[draft.speakerId];
        return (
          <PersonLine key={draft.speakerId} person={draft} label={draft.oldName} placeholder={`${draft.oldName}: who is this?`} lists={lists} onChange={(changes) => change(draft.speakerId, changes)} before={renderPlay(draft)}>
            {renderSuggestion(draft)}
            {namesake && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-border bg-muted/50 px-3 py-1.5 text-sm">
                <p className="min-w-0 flex-1 text-foreground">{draft.name.trim()} is already further up. The same person?</p>
                <Button type="button" variant="ghost" size="sm" onClick={() => merge(draft.speakerId, namesake.speakerId)} className="h-9 text-primary md:h-7">Put together</Button>
              </div>
            )}
            {parts.length > 0 && (
              <ul aria-label={`Put together with ${getDisplayName(draft)}`} className="flex flex-wrap items-center gap-1.5">
                {parts.map((part) => (
                  <li key={part.speakerId} className="flex items-center rounded-full border border-border bg-muted/50 pl-3 text-xs text-foreground">
                    + {part.oldName}
                    <button type="button" aria-label={`Separate ${part.oldName} again`} onClick={() => separate(part.speakerId)} className="flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground md:size-7">
                      <X className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <p className="w-full truncate text-xs text-muted-foreground sm:w-auto sm:flex-1">{sample && `“${sample.text}”`}</p>
              {people.length > 1 && <SamePerson draft={draft} people={people} label="Same person as" onChoose={(into) => merge(draft.speakerId, into)} />}
            </div>
          </PersonLine>
        );
      })}

      {brief.length > 0 && (
        <BriefVoices count={brief.length}>
          {brief.map((draft) => (
            <li key={draft.speakerId} className="flex items-start gap-2.5">
              {renderPlay(draft)}
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-sm leading-5 text-foreground wrap-anywhere">
                  <span className="text-muted-foreground">{draft.oldName}:</span> {samples[draft.speakerId]?.text}
                </p>
                {renderSuggestion(draft)}
                <SamePerson draft={draft} people={people} label="Who is this?" onChoose={(into) => merge(draft.speakerId, into)} onSomebodyElse={() => listAsPerson(draft.speakerId)} />
              </div>
            </li>
          ))}
        </BriefVoices>
      )}
    </fieldset>
  );
}

function PlayVoice({ name, sample, onPlay }: { name: string; sample?: VoiceSample; onPlay: (seconds: number) => void }) {
  return (
    <Button type="button" variant="outline" size="icon" aria-label={`Play the voice of ${name}`} title="Play this voice" disabled={!sample} onClick={() => sample && onPlay(sample.seconds)} className="size-11 rounded-full md:size-9">
      <Play className="size-3.5 fill-current" />
    </Button>
  );
}

interface SuggestionProps {
  suggestion: NameSuggestion;
  onAccept: () => void;
  onPlay: (seconds: number) => void;
}

/** A name with the sentence it comes from, so that nobody has to believe the AI. */
function Suggestion({ suggestion: { name, text, time, seconds }, onAccept, onPlay }: SuggestionProps) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-primary/30 bg-primary/5 py-1.5 pl-3 pr-1.5">
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium text-foreground wrap-anywhere">{name}?</p>
        <button type="button" aria-label={`Play where the name ${name} is said, at ${time}`} onClick={() => onPlay(seconds)} className="block max-w-full cursor-pointer truncate py-2 text-left text-xs text-muted-foreground hover:text-foreground md:py-0">
          <span className="text-primary">{time}</span> “{text}”
        </button>
      </div>
      <Button type="button" size="sm" aria-label={`Use the name ${name}`} onClick={onAccept} className="h-10 md:h-8">Use</Button>
    </div>
  );
}

interface SamePersonProps {
  draft: SpeakerDraft;
  people: SpeakerDraft[];
  label: string;
  onChoose: (speakerId: string) => void;
  onSomebodyElse?: () => void;
}

const SOMEBODY_ELSE = "somebody-else";

/** Chooses the speaker a voice belongs to. The list of the phone itself is the easiest to use there. */
function SamePerson({ draft, people, label, onChoose, onSomebodyElse }: SamePersonProps) {
  return (
    <select
      aria-label={`${getDisplayName(draft)}: ${label}`}
      value=""
      onChange={({ target }) => (target.value === SOMEBODY_ELSE ? onSomebodyElse?.() : onChoose(target.value))}
      className={cn(
        "h-10 cursor-pointer rounded-md border border-input bg-transparent px-2 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:h-8 md:text-xs dark:bg-input/30",
        onSomebodyElse ? "w-full sm:w-64" : "w-full shrink-0 text-muted-foreground sm:w-40",
      )}
    >
      <option value="" disabled className="bg-popover text-popover-foreground">{label}</option>
      {people.filter(({ speakerId }) => speakerId !== draft.speakerId).map((other) => (
        <option key={other.speakerId} value={other.speakerId} className="bg-popover text-popover-foreground">{getDisplayName(other)}</option>
      ))}
      {onSomebodyElse && <option value={SOMEBODY_ELSE} className="bg-popover text-popover-foreground">Somebody else</option>}
    </select>
  );
}

/** Voices that were hardly heard. Out of the way until somebody wants to sort them. */
function BriefVoices({ count, children }: { count: number; children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="rounded-lg border border-border">
      <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-foreground">{pluralize(count, "voice")} with only one or two sentences</span>
          <span className="block text-xs text-muted-foreground">Most of them belong to somebody above. Listen and choose who it is.</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
      </button>
      {isOpen && <ul className="space-y-4 border-t border-border p-3">{children}</ul>}
    </div>
  );
}
