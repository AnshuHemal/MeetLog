"use client";

import { createContext, useContext, useState } from "react";

interface MobileMenuContextValue {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
}

const MobileMenuContext = createContext<MobileMenuContextValue | null>(null);

/** The "More" menu that opens from the tab bar on phones and tablets. */
export function useMobileMenu(): MobileMenuContextValue {
  const context = useContext(MobileMenuContext);
  if (!context) throw new Error("useMobileMenu must be used within MobileMenuProvider");
  return context;
}

export function MobileMenuProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  return <MobileMenuContext.Provider value={{ isOpen, setIsOpen }}>{children}</MobileMenuContext.Provider>;
}
