"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { onPageChange } from "@/lib/page-change";

/** A page that never arrives must not leave the bar behind. */
const GIVE_UP_AFTER_MS = 20_000;

const getAddress = ({ pathname, searchParams }: URL) => `${pathname}?${searchParams}`;

/** Moves the bar without React, which postpones and drops updates while it changes the page. */
class LoadingBar {
  private growing: Animation | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly element: HTMLElement) {}

  start() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.finish(), GIVE_UP_AFTER_MS);
    if (this.growing) return; // Another page was chosen before the first one arrived

    this.element.getAnimations().forEach((animation) => animation.cancel());
    this.element.ariaHidden = "false";
    this.growing = this.element.animate(
      { transform: ["scaleX(0)", "scaleX(0.92)"], opacity: [1, 1] },
      { duration: 12_000, easing: "cubic-bezier(0.05, 0.75, 0.1, 1)", fill: "forwards" },
    );
  }

  finish() {
    clearTimeout(this.timer);
    if (!this.growing) return;
    const { transform } = getComputedStyle(this.element);
    this.growing.cancel();
    this.growing = null;
    this.element.ariaHidden = "true";
    // From where it is to the end, then it fades
    this.element.animate(
      [{ transform, opacity: 1 }, { transform: "scaleX(1)", opacity: 1, offset: 0.55 }, { transform: "scaleX(1)", opacity: 0 }],
      { duration: 350, easing: "ease-out" },
    );
  }
}

/** A thin bar at the top while the next page loads. The current page stays as it is until then. */
export function NavigationProgress() {
  const address = `${usePathname()}?${useSearchParams()}`;
  const elementRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<LoadingBar | null>(null);
  const addressRef = useRef(address);

  useEffect(() => {
    if (!elementRef.current) return;
    const bar = (barRef.current = new LoadingBar(elementRef.current));
    const stopListening = onPageChange((url) => {
      // A jump on the same page loads nothing. It also ends what was loading, when someone changes their mind.
      if (getAddress(new URL(url, window.location.href)) === addressRef.current) bar.finish();
      else bar.start();
    });
    return () => {
      stopListening();
      bar.finish();
    };
  }, []);

  useEffect(() => {
    addressRef.current = address;
    barRef.current?.finish(); // The page is there
  }, [address]);

  return (
    <div
      ref={elementRef}
      role="progressbar"
      aria-label="Loading page"
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[99999] h-[3px] origin-left bg-primary opacity-0 shadow-[0_0_6px_0_var(--primary)]"
    />
  );
}
