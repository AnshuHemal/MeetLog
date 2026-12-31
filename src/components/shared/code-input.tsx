"use client";

import { REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

export const CODE_LENGTH = 6;

interface CodeInputProps {
  id?: string;
  value: string;
  onChange: (code: string) => void;
  autoFocus?: boolean;
  disabled?: boolean;
  isInvalid?: boolean;
}

/** For the codes we send by email. A pasted code may have spaces and small letters. */
export function CodeInput({ id, value, onChange, autoFocus, disabled, isInvalid }: CodeInputProps) {
  return (
    <InputOTP
      id={id}
      value={value}
      onChange={(code) => onChange(code.toUpperCase())}
      maxLength={CODE_LENGTH}
      pattern={REGEXP_ONLY_DIGITS_AND_CHARS}
      pasteTransformer={(text) => text.replace(/[^a-z0-9]/gi, "")}
      inputMode="text"
      autoCapitalize="characters"
      autoFocus={autoFocus}
      disabled={disabled}
      aria-invalid={isInvalid}
    >
      <InputOTPGroup>
        {Array.from({ length: CODE_LENGTH }, (_, index) => (
          <InputOTPSlot key={index} index={index} aria-invalid={isInvalid} className="size-11 text-base font-semibold" />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}
