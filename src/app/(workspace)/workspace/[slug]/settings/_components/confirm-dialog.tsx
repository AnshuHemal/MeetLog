"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export interface Confirmation {
  title: string;
  text: string;
  button: string;
  isDangerous?: boolean;
  onConfirm: () => void;
}

interface ConfirmDialogProps {
  /** What to ask. Null while there is nothing. */
  confirmation: Confirmation | null;
  isBusy: boolean;
  onClose: () => void;
}

/** Asks once more before a change that is hard to take back. */
export function ConfirmDialog({ confirmation, isBusy, onClose }: ConfirmDialogProps) {
  // The text stays while the window closes
  const [shown, setShown] = useState(confirmation);
  if (confirmation && confirmation !== shown) setShown(confirmation);

  return (
    <AlertDialog open={confirmation !== null} onOpenChange={(isOpen) => !isOpen && !isBusy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">{shown?.title}</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">{shown?.text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isBusy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={shown?.isDangerous ? "destructive" : "default"}
            disabled={isBusy}
            onClick={(event) => {
              event.preventDefault(); // It closes when the change is saved
              shown?.onConfirm();
            }}
          >
            {isBusy && <Loader2 className="animate-spin" />} {shown?.button}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
