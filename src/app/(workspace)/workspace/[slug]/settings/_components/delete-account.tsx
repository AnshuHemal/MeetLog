"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { CODE_LENGTH, CodeInput } from "@/components/shared/code-input";
import { Label } from "@/components/ui/label";
import { useCountdown } from "@/hooks/use-countdown";
import type { AccountDeletionPlan } from "@/lib/deletion/account";
import { turnOffPush } from "@/lib/pwa/push-subscription";
import { discardSharedRecording } from "@/lib/pwa/shared-recording";
import { pluralize } from "@/lib/utils";
import { sendDeletionCodeAction } from "../actions";
import { DeletionDialog } from "./deletion-dialog";
import { requestDeletion } from "./request-deletion";
import { DangerRow } from "./settings-section";

const RESEND_AFTER_SECONDS = 30;

function describePlan({ deleted, handedOver }: AccountDeletionPlan): string[] {
  return [
    "Your name, email address, sign-in and private questions to the AI will be deleted.",
    ...deleted.map(({ name, meetings }) => `The workspace “${name}” will be deleted, with ${pluralize(meetings, "meeting")} and all recordings.`),
    ...handedOver.map(({ name, newOwner }) => `The workspace “${name}” stays, because others use it. ${newOwner.name} becomes its owner.`),
  ];
}

/** First says what will be gone, then asks for a code from the person's email. */
export function DeleteAccount({ email, plan }: { email: string; plan: AccountDeletionPlan }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isCodeSent, setIsCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [secondsToResend, startCountdown] = useCountdown();
  const isBusy = isSending || isDeleting;

  async function sendCode() {
    setIsSending(true);
    setError(null);
    const result = await sendDeletionCodeAction().catch(() => null);
    setIsSending(false);
    if (!result?.success) return setError(result?.error ?? "The email could not be sent. Please check your connection and try again.");
    setCode("");
    setIsCodeSent(true);
    startCountdown(RESEND_AFTER_SECONDS);
  }

  async function handleDelete() {
    setIsDeleting(true);
    setError(null);
    const problem = await requestDeletion("/api/account", { code });
    if (problem) {
      setIsDeleting(false);
      setCode("");
      return setError(problem);
    }
    // Nothing of this person stays on the device either
    await Promise.allSettled([discardSharedRecording(), turnOffPush()]);
    localStorage.clear();
    window.location.replace("/account-deleted");
  }

  return (
    <>
      <DangerRow
        title="Delete your account"
        description="With every workspace that only you use."
        buttonLabel="Delete account"
        onClick={() => {
          setIsCodeSent(false);
          setError(null);
          setIsOpen(true);
        }}
      />
      <DeletionDialog
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        title="Delete your account?"
        consequences={describePlan(plan)}
        confirmLabel={isCodeSent ? "Delete account" : "Email me a code"}
        isFirstStep={!isCodeSent}
        canConfirm={!isCodeSent || code.length === CODE_LENGTH}
        isBusy={isBusy}
        isDeleting={isDeleting}
        error={error}
        onConfirm={isCodeSent ? handleDelete : sendCode}
      >
        {isCodeSent ? (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="space-y-2">
            <Label htmlFor="deletion-code">Code from your email</Label>
            <CodeInput id="deletion-code" value={code} onChange={setCode} autoFocus disabled={isBusy} isInvalid={error !== null && code === ""} />
            <p className="text-sm text-muted-foreground wrap-anywhere">
              Sent to {email}.{" "}
              <button
                type="button"
                onClick={sendCode}
                disabled={isBusy || secondsToResend > 0}
                className="font-medium text-primary underline-offset-4 hover:underline disabled:pointer-events-none disabled:text-muted-foreground"
              >
                {secondsToResend > 0 ? `Send again in ${secondsToResend} s` : "Send again"}
              </button>
            </p>
          </motion.div>
        ) : (
          <p className="text-sm leading-6 text-muted-foreground wrap-anywhere">To make sure it is you, we send a code to {email}.</p>
        )}
      </DeletionDialog>
    </>
  );
}
