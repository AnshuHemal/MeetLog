import type { MinutesFactsData } from "@/lib/minutes/record";
import { SECTIONS, type MinutesItem } from "@/lib/minutes/sections";
import type { MinutesPlace } from "@/lib/minutes/types";
import { MinutesFacts } from "./minutes-facts";
import { MinutesSection } from "./minutes-section";
import { MinutesTopics } from "./minutes-topics";
import type { MinutesEditor } from "./use-minutes-items";

interface MinutesSectionsProps {
  facts: MinutesFactsData;
  items: MinutesItem[];
  /** Null when they can only be read. */
  editor: MinutesEditor | null;
  onEditDetails?: () => void;
  /** Names to choose an owner from. */
  people?: string[];
}

/** What is known on the left, what follows from it on the right. Below each other on small screens. */
const COLUMNS: MinutesPlace[][] = [
  ["STATUS", "CONCLUSION", "DISCUSSED"],
  ["ACTION", "CHECKLIST", "OPEN", "NOTE"],
];

/** The whole MOM, in the order of the document. */
export function MinutesSections({ facts, items, editor, onEditDetails, people = [] }: MinutesSectionsProps) {
  const getItems = (place: MinutesPlace) => items.filter((item) => item.place === place);

  function renderSection(place: MinutesPlace) {
    const sectionItems = getItems(place);
    if (place === "DISCUSSED") return <MinutesTopics key={place} items={sectionItems} people={people} editor={editor} />;
    // The current format has no notes, but older MOMs do
    if (sectionItems.length === 0 && (place === "NOTE" || !editor)) return null;
    return <MinutesSection key={place} section={SECTIONS.find((section) => section.place === place)!} items={sectionItems} people={people} editor={editor} />;
  }

  return (
    <>
      {renderSection("SUMMARY")}
      <MinutesFacts facts={facts} purpose={getItems("AGENDA")} project={getItems("PROJECT")} editor={editor} onEdit={onEditDetails} />
      <div className="grid items-start gap-4 sm:gap-6 @4xl/page:grid-cols-2">
        {COLUMNS.map((places) => <div key={places[0]} className="grid min-w-0 gap-4 sm:gap-6">{places.map(renderSection)}</div>)}
      </div>
    </>
  );
}
