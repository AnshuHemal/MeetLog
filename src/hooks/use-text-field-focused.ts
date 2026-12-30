import { useEffect, useState } from "react";

const TEXT_FIELD = 'input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"]), textarea, [contenteditable="true"]';

/** True while someone is typing on a touch screen, when the keyboard needs the space. */
export function useTextFieldFocused(): boolean {
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;

    const update = () => setIsFocused(document.activeElement?.matches(TEXT_FIELD) ?? false);
    const updateAfterBlur = () => requestAnimationFrame(update); // Focus may move to another field
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", updateAfterBlur);
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", updateAfterBlur);
    };
  }, []);

  return isFocused;
}
