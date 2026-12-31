"use client";

import { Loader2 } from "lucide-react";
import { FadeIn } from "@/components/motion/fade-in";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SettingsSectionProps {
  title: string;
  description: string;
  /** Sections appear one after the other. */
  order: number;
  isDangerous?: boolean;
  children: React.ReactNode;
}

/** The title on the left and its card on the right. On phones, one below the other. */
export function SettingsSection({ title, description, order, isDangerous, children }: SettingsSectionProps) {
  return (
    <FadeIn delay={order * 0.06}>
      <section aria-label={title} className="grid gap-4 py-7 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10 lg:py-9">
        <div>
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
        </div>
        <div className={cn("min-w-0 overflow-hidden rounded-2xl border bg-card shadow-2xs", isDangerous ? "border-destructive/30" : "border-border")}>{children}</div>
      </section>
    </FadeIn>
  );
}

interface SettingsFormProps {
  /** Next to the button. */
  hint?: React.ReactNode;
  saveLabel?: string;
  canSave: boolean;
  isSaving: boolean;
  onSave: () => void;
  children: React.ReactNode;
}

/** Fields with a bar below that has the save button. Enter saves too. */
export function SettingsForm({ hint, saveLabel = "Save", canSave, isSaving, onSave, children }: SettingsFormProps) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave && !isSaving) onSave();
      }}
    >
      <div className="space-y-5 p-5 sm:p-6">{children}</div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-border bg-muted/30 px-5 py-3 sm:px-6">
        <div className="min-w-0 flex-1 text-sm text-muted-foreground">{hint}</div>
        <Button type="submit" disabled={!canSave || isSaving} className="h-10 min-w-20 md:h-9">
          {isSaving && <Loader2 className="animate-spin" />} {saveLabel}
        </Button>
      </div>
    </form>
  );
}

/** One thing to delete, with its button. */
export function DangerRow({ title, description, buttonLabel, onClick }: { title: string; description: string; buttonLabel: string; onClick: () => void }) {
  return (
    <div className="flex flex-col gap-4 border-destructive/20 p-5 not-first:border-t sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-foreground wrap-anywhere">{title}</h3>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={onClick}
        className="h-10 shrink-0 border-destructive/40 text-red-700 hover:bg-destructive/10 hover:text-red-700 md:h-9 dark:text-red-400 dark:hover:text-red-400"
      >
        {buttonLabel}
      </Button>
    </div>
  );
}
