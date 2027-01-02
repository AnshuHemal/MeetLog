"use client";

import { useState } from "react";
import { LogoutConfirmationModal } from "@/components/shared/logout-confirmation-modal";
import { Button } from "@/components/ui/button";

interface SwitchAccountProps {
  /** Who is signed in now. */
  user: { name: string; email: string; image?: string | null };
  /** The invitation, to come back to. */
  path: string;
}

/** For somebody who is signed in with another address than the invited one. */
export function SwitchAccount({ user, path }: SwitchAccountProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="w-full space-y-4">
      <p className="text-sm leading-6 text-muted-foreground wrap-anywhere">
        You are signed in as <strong className="font-semibold text-foreground">{user.email}</strong>. To join, sign out and use the invited address, or ask for an invitation to this one.
      </p>
      <Button type="button" onClick={() => setIsOpen(true)} className="h-11 w-full md:h-10">Use another account</Button>
      <LogoutConfirmationModal open={isOpen} onClose={() => setIsOpen(false)} user={user} redirectUrl={path} />
    </div>
  );
}
