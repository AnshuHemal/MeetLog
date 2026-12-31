"use client";

import Link from "next/link";
import { Check, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Minutes } from "@/lib/minutes/types";

interface VersionsMenuProps {
  minutes: Pick<Minutes, "isFinal" | "versions">;
  /** The address of the MOM. */
  href: string;
  /** The version on the screen. Null for the draft. */
  shown: number | null;
}

export const formatStamp = (date: string) => new Date(date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Every version that was final. Only there when there is something to choose. */
export function VersionsMenu({ minutes: { isFinal, versions }, href, shown }: VersionsMenuProps) {
  if (versions.length + (isFinal ? 0 : 1) < 2) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-10 md:h-9">
          <History /> Versions
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-64 overflow-y-auto pointer-coarse:[&_[role=menuitem]]:min-h-12">
        {!isFinal && <Entry href={href} name="Current draft" about="Can be changed" isShown={shown === null} />}
        {versions.map(({ number, finalizedAt, finalizedBy }) => (
          <Entry
            key={number}
            href={`${href}?version=${number}`}
            name={`Version ${number}`}
            about={[formatStamp(finalizedAt), finalizedBy].filter(Boolean).join(", ")}
            isShown={shown === number}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Entry({ href, name, about, isShown }: { href: string; name: string; about: string; isShown: boolean }) {
  return (
    <DropdownMenuItem asChild>
      <Link href={href} aria-current={isShown ? "page" : undefined}>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">{about}</span>
        </span>
        {isShown && <Check className="text-primary" />}
      </Link>
    </DropdownMenuItem>
  );
}
