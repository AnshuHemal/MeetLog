import { Input } from "@/components/ui/input";
import { MAX_PERSON_LENGTH, type Person } from "@/lib/meeting-details/types";

/** Somebody in a form. Empty fields are empty texts there. */
export interface PersonDraft {
  name: string;
  company: string;
}

export const toPerson = ({ name, company }: PersonDraft): Person => ({ name, company: company || null });

interface PersonLineProps {
  person: PersonDraft;
  /** For screen readers, which do not see the placeholder of a filled field. */
  label: string;
  placeholder: string;
  /** The ids of the lists to choose from. */
  lists: { people: string; companies: string };
  autoFocus?: boolean;
  onChange: (changes: Partial<PersonDraft>) => void;
  before?: React.ReactNode;
  after?: React.ReactNode;
  /** Below the fields. */
  children?: React.ReactNode;
}

/** Name and company of one person. On phones, one below the other. */
export function PersonLine({ person, label, placeholder, lists, autoFocus, onChange, before, after, children }: PersonLineProps) {
  const field = "h-11 text-base md:h-9 md:text-sm";
  return (
    <div className="flex items-start gap-2.5">
      {before}
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="grid gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Input aria-label={`${label}: name`} value={person.name} placeholder={placeholder} list={lists.people} maxLength={MAX_PERSON_LENGTH} autoComplete="off" autoFocus={autoFocus} onChange={(event) => onChange({ name: event.target.value })} className={field} />
          <Input aria-label={`${label}: company`} value={person.company} placeholder="Company (optional)" list={lists.companies} maxLength={MAX_PERSON_LENGTH} autoComplete="off" onChange={(event) => onChange({ company: event.target.value })} className={field} />
        </div>
        {children}
      </div>
      {after}
    </div>
  );
}
