import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";

/** Shows text that arrives in large pieces at an even pace, like someone typing quickly. */
export function useTypewriter(text: string): string {
  const [length, setLength] = useState(0);
  const isInstant = useReducedMotion();
  const isBehind = !isInstant && length < text.length;

  useEffect(() => {
    if (!isBehind) return;
    // The further behind, the faster, so it never falls more than a moment behind.
    const frame = requestAnimationFrame(() => setLength(length + Math.ceil((text.length - length) / 12)));
    return () => cancelAnimationFrame(frame);
  }, [isBehind, length, text.length]);

  return isBehind ? text.slice(0, length) : text;
}
