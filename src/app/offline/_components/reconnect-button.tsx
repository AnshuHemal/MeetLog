"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LAUNCH_URL, OFFLINE_URL } from "@/config/pwa";
import { cn } from "@/lib/utils";

/** This page is shown at the address the person asked for, so reloading takes them there. */
function openRequestedPage() {
  if (window.location.pathname === OFFLINE_URL) window.location.replace(LAUNCH_URL);
  else window.location.reload();
}

export function ReconnectButton() {
  const [isTrying, setIsTrying] = useState(false);

  useEffect(() => {
    window.addEventListener("online", openRequestedPage);
    return () => window.removeEventListener("online", openRequestedPage);
  }, []);

  return (
    <Button
      size="lg"
      disabled={isTrying}
      onClick={() => {
        setIsTrying(true);
        openRequestedPage();
      }}
      className="mt-8 h-11 min-w-40 gap-2 rounded-xl"
    >
      <RefreshCw className={cn("size-4", isTrying && "animate-spin")} />
      {isTrying ? "Connecting..." : "Try again"}
    </Button>
  );
}
