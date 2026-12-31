/** The number a section has in the format of the company. */
export function SectionNumber({ children }: { children: number }) {
  return (
    <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold tabular-nums text-primary">
      {children}
    </span>
  );
}
