"use client";

import { Loader2 } from "lucide-react";
import { FadeIn } from "@/components/motion/fade-in";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SettingsSectionProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  /** Sections appear one after the other. */
  order: number;
  isDangerous?: boolean;
  /** Takes a whole row. */
  isWide?: boolean;
  children: React.ReactNode;
}

/** A card of the page. Cards next to each other are equally tall. */
export function SettingsSection({ icon, title, description, order, isDangerous, isWide, children }: SettingsSectionProps) {
  return (
    <FadeIn delay={order * 0.06} className={cn("min-w-0", isWide && "@4xl/page:col-span-2")}>
      <section
        aria-label={title}
        className={cn("@container/card flex h-full flex-col overflow-hidden rounded-2xl border bg-card", isDangerous ? "border-destructive/30" : "border-border")}
      >
        <div className="flex items-center gap-3.5 px-5 pt-5 sm:px-6 sm:pt-6">
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-xl",
              isDangerous ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
            )}
          >
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">{title}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
        {children}
      </section>
    </FadeIn>
  );
}

/** Two fields next to each other where the card is wide enough. */
export function FieldGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-5 @xl/card:grid-cols-2 @xl/card:gap-6">{children}</div>;
}

/** Looks like a field, but cannot be changed. */
export function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-sm font-medium leading-none text-foreground">{label}</p>
      <p title={value} className="h-11 truncate rounded-md border border-border bg-muted/50 px-3 text-base leading-[2.625rem] text-muted-foreground md:h-9 md:text-sm md:leading-[2.125rem]">
        {value}
      </p>
    </div>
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
      className="flex flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave && !isSaving) onSave();
      }}
    >
      <div className="flex-1 space-y-5 p-5 sm:p-6">{children}</div>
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
    <div className="flex flex-1 flex-col justify-center gap-4 border-destructive/20 p-5 not-last:border-b sm:p-6 @md/card:flex-row @md/card:items-center @md/card:justify-between">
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
