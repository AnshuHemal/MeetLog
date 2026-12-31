import { SECTIONS, type MinutesItem } from "@/lib/minutes/sections";
import { MinutesSection } from "./minutes-section";
import type { MinutesEditor } from "./use-minutes-items";

interface MinutesSectionsProps {
  items: MinutesItem[];
  /** Null when they can only be read. */
  editor: MinutesEditor | null;
  /** Names to choose an owner from. */
  people?: string[];
}

/** What was talked about on the left, what follows from it on the right. Below each other on small screens. */
const COLUMNS = [SECTIONS.slice(0, 3), SECTIONS.slice(3)];

/** Points 4 to 9 of the MOM. */
export function MinutesSections({ items, editor, people = [] }: MinutesSectionsProps) {
  return (
    <div className="grid items-start gap-4 sm:gap-6 @4xl/page:grid-cols-2">
      {COLUMNS.map((sections, index) => (
        <div key={index} className="grid min-w-0 gap-4 sm:gap-6">
          {sections.map((section) => (
            <MinutesSection key={section.place} section={section} items={items.filter(({ place }) => place === section.place)} people={people} editor={editor} />
          ))}
        </div>
      ))}
    </div>
  );
}
