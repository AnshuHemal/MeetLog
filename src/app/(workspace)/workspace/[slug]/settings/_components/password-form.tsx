"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { CODE_LENGTH, CodeInput } from "@/components/shared/code-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useCountdown } from "@/hooks/use-countdown";
import { authClient } from "@/lib/auth-client";
import { turnOffPushOnOtherDevices } from "@/lib/pwa/push-subscription";
import { FieldGrid, SettingsForm } from "./settings-section";

const MIN_LENGTH = 8;
const MAX_LENGTH = 128;
const RESEND_AFTER_SECONDS = 30;
const INPUT_CLASS = "h-11 text-base md:h-9 md:text-sm";

const MESSAGES: Record<string, string> = {
  INVALID_PASSWORD: "Your current password is not correct.",
  INVALID_OTP: "This code is not correct.",
  OTP_EXPIRED: "This code has expired. Please ask for a new one.",
  TOO_MANY_ATTEMPTS: "There were too many wrong codes. Please ask for a new one.",
};

type AuthError = { code?: string; status?: number };

function describe(error: AuthError | null | undefined): string {
  if (error?.status === 429) return "Too many tries. Please wait a minute and try again.";
  return MESSAGES[error?.code ?? ""] ?? "This could not be saved. Please check your connection and try again.";
}

interface PasswordFormProps {
  email: string;
  hasPassword: boolean;
  /** Such as "Google", for people who sign in without a password. */
  otherSignIns: string[];
}

/**
 * Changes the password with the current one. Whoever forgot it, or never had one, gets a code
 * by email instead.
 */
export function PasswordForm({ email, otherSignIns, ...props }: PasswordFormProps) {
  const [hasPassword, setHasPassword] = useState(props.hasPassword);
  const [usesCode, setUsesCode] = useState(false);
  const [proof, setProof] = useState(""); // The current password or the code
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [secondsToResend, startCountdown] = useCountdown();

  async function sendCode() {
    setIsSending(true);
    setError(null);
    const result = await authClient.emailOtp.requestPasswordReset({ email }).catch(() => null);
    setIsSending(false);
    if (!result || result.error) return setError(result?.error?.status === 429 ? describe(result.error) : "The email could not be sent. Please try again.");
    setUsesCode(true);
    setProof("");
    startCountdown(RESEND_AFTER_SECONDS);
  }

  async function save() {
    setIsSaving(true);
    setError(null);
    const result = usesCode
      ? await authClient.emailOtp.resetPassword({ email, otp: proof, password }).catch(() => null)
      : await authClient.changePassword({ currentPassword: proof, newPassword: password }).catch(() => null);
    if (!result || result.error) {
      setIsSaving(false);
      return setError(describe(result?.error));
    }

    // Not with the option of changePassword: that one also replaces this session, and any request
    // still on its way with the old one would then sign this device out too.
    const others = await authClient.revokeOtherSessions().catch(() => null);
    await turnOffPushOnOtherDevices().catch(() => {});
    setIsSaving(false);
    setHasPassword(true);
    setUsesCode(false);
    setProof("");
    setPassword("");
    if (others && !others.error) toast.success("Your new password is saved", { description: "All your other devices are signed out." });
    else toast.warning("Your new password is saved, but your other devices are still signed in", { description: "Change it once more to sign them out." });
  }

  if (!hasPassword && !usesCode) {
    return (
      <div className="flex flex-1 flex-col justify-center gap-4 p-5 sm:p-6 @md/card:flex-row @md/card:items-center @md/card:justify-between">
        <div className="text-sm leading-6 text-muted-foreground">
          <p>You sign in with {otherSignIns.join(" and ") || "a code"}. With a password, you can also sign in with your email address.</p>
          {error && <p role="alert" className="mt-1 text-destructive">{error}</p>}
        </div>
        <Button type="button" variant="outline" onClick={sendCode} disabled={isSending} className="h-10 shrink-0 md:h-9">
          {isSending ? <Loader2 className="animate-spin" /> : <Mail />} Add a password
        </Button>
      </div>
    );
  }

  const isProofGiven = usesCode ? proof.length === CODE_LENGTH : proof !== "";
  const link = "font-medium text-primary underline-offset-4 hover:underline disabled:pointer-events-none disabled:text-muted-foreground";

  return (
    <SettingsForm canSave={isProofGiven && password.length >= MIN_LENGTH} isSaving={isSaving} onSave={save} hint="Signs you out on all your other devices.">
      {/* Tells password managers whose password this is */}
      <input type="email" autoComplete="username" value={email} readOnly hidden />

      <FieldGrid>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={usesCode ? "code" : "password"}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
            className="min-w-0 space-y-2"
          >
            {usesCode ? (
              <>
                <Label htmlFor="password-code">Code from your email</Label>
                <CodeInput id="password-code" value={proof} onChange={setProof} autoFocus isInvalid={error !== null} />
                <p className="text-sm text-muted-foreground wrap-anywhere">
                  Sent to {email}.{" "}
                  <button type="button" onClick={sendCode} disabled={isSending || secondsToResend > 0} className={link}>
                    {secondsToResend > 0 ? `Send again in ${secondsToResend} s` : "Send again"}
                  </button>
                </p>
              </>
            ) : (
              <>
                <Label htmlFor="current-password">Current password</Label>
                <PasswordInput id="current-password" value={proof} onChange={(event) => setProof(event.target.value)} autoComplete="current-password" aria-invalid={error !== null} className={INPUT_CLASS} />
                <button type="button" onClick={sendCode} disabled={isSending} className={`text-sm ${link}`}>
                  {isSending ? "Sending a code..." : "Forgot it? Get a code by email"}
                </button>
              </>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="min-w-0 space-y-2">
          <Label htmlFor="new-password">New password</Label>
          <PasswordInput
            id="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            maxLength={MAX_LENGTH}
            autoComplete="new-password"
            aria-describedby="new-password-hint"
            className={INPUT_CLASS}
          />
          <p id="new-password-hint" className="text-sm text-muted-foreground">At least {MIN_LENGTH} characters.</p>
        </div>
      </FieldGrid>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </SettingsForm>
  );
}
