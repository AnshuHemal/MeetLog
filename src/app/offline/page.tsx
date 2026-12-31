import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { ReconnectButton } from "./_components/reconnect-button";

// The service worker stores this page on the device, so it must not depend on who is signed in.
export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "You're offline",
  robots: { index: false, follow: false },
};

/** Bar heights of the logo's soundwave, repeated to fill the width. */
const WAVE = [28, 52, 80, 52, 28, 44, 68, 44, 28, 52, 80, 52, 28];

export default function OfflinePage() {
  return (
    // Above the "You're offline" banner (z-60)
    <div className="relative z-70 flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-6 py-12 pt-safe pb-safe">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-size-[4rem_4rem] opacity-40"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_50%,transparent_20%,var(--background)_100%)]"
      />

      <div className="absolute left-6 top-6 z-10 mt-safe">
        <Logo size={24} asLink={false} />
      </div>

      {/* Animated with CSS only: the text must show even if the scripts could not be stored. */}
      <main className="relative z-10 flex w-full max-w-sm flex-col items-center text-center">
        <div aria-hidden className="relative mb-8 flex h-24 items-center justify-center gap-1.5">
          {WAVE.map((height, index) => (
            <span
              key={index}
              className="wave-settle w-1.5 rounded-full bg-primary/70"
              style={{ height, animationDelay: `${index * 60}ms` }}
            />
          ))}
          <span className="absolute flex size-14 items-center justify-center rounded-2xl border border-border bg-card shadow-lg">
            <WifiOff className="size-6 text-muted-foreground" />
          </span>
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-foreground">You&apos;re offline</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Your meetings are safe online. This page opens by itself as soon as your connection is back.
        </p>

        <ReconnectButton />
      </main>
    </div>
  );
}
