"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { WorkspaceRole } from "@/generated/prisma/enums";
import { getRole, type ROLES } from "@/lib/team/roles";

interface RoleMenuProps {
  /** What the menu is for, such as "Role of Asha Rao". */
  label: string;
  value: WorkspaceRole;
  choices: typeof ROLES;
  onChange: (role: WorkspaceRole) => void;
  isDisabled?: boolean;
}

/** Chooses a role, with a sentence about what each of them may do. */
export function RoleMenu({ label, value, choices, onChange, isDisabled }: RoleMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" disabled={isDisabled} aria-label={`${label}: ${getRole(value).label}`} className="h-11 min-w-28 justify-between font-medium md:h-9">
          {getRole(value).label} <ChevronDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
        <DropdownMenuRadioGroup value={value} onValueChange={(role) => role !== value && onChange(role as WorkspaceRole)}>
          {choices.map(({ role, label: name, about }) => (
            <DropdownMenuRadioItem key={role} value={role} className="py-2">
              <span className="min-w-0">
                <span className="block font-medium">{name}</span>
                <span className="block text-xs leading-5 text-muted-foreground">{about}</span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
