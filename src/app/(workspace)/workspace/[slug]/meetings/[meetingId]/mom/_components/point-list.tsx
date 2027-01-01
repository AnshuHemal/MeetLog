import type { MinutesItem } from "@/lib/minutes/sections";
import { PointLine, type PointMark } from "./point-line";
import type { MinutesEditor } from "./use-minutes-items";

interface PointListProps {
  items: MinutesItem[];
  /** What stands in front of each point. */
  mark: PointMark;
  people: string[];
  /** Null when they can only be read. */
  editor: MinutesEditor | null;
}

export function PointList({ items, mark, people, editor }: PointListProps) {
  return (
    <ul className="space-y-0.5">
      {items.map((item, index) => (
        <PointLine
          key={item.id}
          item={item}
          mark={mark}
          number={index + 1}
          isFirst={index === 0}
          isLast={index === items.length - 1}
          people={people}
          editor={item.id.startsWith("new-") ? null : editor}
        />
      ))}
    </ul>
  );
}
