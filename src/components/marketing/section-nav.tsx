"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

interface SectionNavProps {
  sections: { id: string; title: string }[];
}

/** Contents list for wide screens. It marks the section that is being read. */
export function SectionNav({ sections }: SectionNavProps) {
  const [activeId, setActiveId] = useState(sections[0]?.id);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const entered = entries.find((entry) => entry.isIntersecting);
        if (entered) setActiveId(entered.target.id);
      },
      { rootMargin: "-20% 0px -70% 0px" }, // A thin band near the top of the screen
    );
    for (const { id } of sections) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav aria-label="On this page" className="sticky top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto">
      <p className="mb-3 pl-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">On this page</p>
      <ul className="border-l border-border">
        {sections.map(({ id, title }) => {
          const isActive = id === activeId;
          return (
            <li key={id} className="relative">
              {isActive && (
                <motion.span
                  layoutId="active-section"
                  transition={{ type: "spring", stiffness: 480, damping: 40 }}
                  className="absolute inset-y-0 -left-px w-0.5 rounded-full bg-primary"
                />
              )}
              <a
                href={`#${id}`}
                aria-current={isActive ? "location" : undefined}
                className={cn(
                  "block py-1.5 pl-4 text-sm transition-colors hover:text-foreground",
                  isActive ? "font-medium text-foreground" : "text-muted-foreground",
                )}
              >
                {title}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
