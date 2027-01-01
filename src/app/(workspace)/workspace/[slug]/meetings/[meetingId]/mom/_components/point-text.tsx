import { readPointText } from "@/lib/minutes/sections";
import type { MinutesPlace } from "@/lib/minutes/types";

/** Where a point begins with its message in bold, as in the document. */
export const hasLead = (place: MinutesPlace) => place === "STATUS" || place === "CONCLUSION" || place === "DISCUSSED" || place === "NOTE";

/** The text of a point, with its message in bold and its own list below it. */
export function PointText({ text, place }: { text: string; place: MinutesPlace }) {
  const { lead, rest, details } = readPointText(text);
  return (
    <>
      <p className="whitespace-pre-line">
        {lead && (hasLead(place) ? <strong className="font-semibold">{lead}</strong> : lead)}
        {lead && rest && " "}
        {rest}
      </p>
      {details.length > 0 && (
        <ul className="mt-1 list-[circle] space-y-0.5 pl-5 marker:text-muted-foreground">
          {details.map((detail, index) => <li key={index}>{detail}</li>)}
        </ul>
      )}
    </>
  );
}
