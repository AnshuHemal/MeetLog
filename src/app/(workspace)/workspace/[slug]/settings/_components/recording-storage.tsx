"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleCheck, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

const POPUP = { width: 560, height: 680 };

interface DriveStatus {
  isConnected: boolean;
  email: string | null;
}

async function loadStatus(): Promise<DriveStatus> {
  const answer = await fetch("/api/auth/gdrive/status").then((response) => response.json()).catch(() => null);
  return { isConnected: Boolean(answer?.isAuthorized), email: answer?.email ?? null };
}

/**
 * The Google Drive account that all recordings are kept in. It is shared by every workspace, so
 * only the administrator of the app gets to see this.
 */
export function RecordingStorage() {
  const [status, setStatus] = useState<DriveStatus | null>(null); // Null while it is checked
  const [isConnecting, setIsConnecting] = useState(false);

  const refresh = useCallback(async () => {
    setStatus(null);
    setStatus(await loadStatus());
  }, []);

  useEffect(() => {
    void loadStatus().then(setStatus);

    // Sent by the window in which Google asks for permission
    const handleMessage = ({ origin, data }: MessageEvent) => {
      if (origin !== window.location.origin || data?.type !== "GDRIVE_AUTH_SUCCESS") return;
      setIsConnecting(false);
      setStatus({ isConnected: true, email: data.email || null });
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  function connect() {
    const left = window.screenX + (window.outerWidth - POPUP.width) / 2;
    const top = window.screenY + (window.outerHeight - POPUP.height) / 2;
    const popup = window.open("/api/auth/gdrive/auth", "gdrive_auth_popup", `width=${POPUP.width},height=${POPUP.height},left=${left},top=${top}`);
    setIsConnecting(true);

    const timer = setInterval(() => {
      if (popup && !popup.closed) return;
      clearInterval(timer);
      setIsConnecting(false);
      void refresh();
    }, 1000);
  }

  return (
    <div className="flex flex-1 flex-col justify-center gap-4 p-5 sm:p-6 @md/card:flex-row @md/card:items-center @md/card:justify-between">
      <div role="status" className="flex min-w-0 items-center gap-2.5 text-sm">
        {status === null ? (
          <>
            <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
            <span className="text-muted-foreground">Checking the connection...</span>
          </>
        ) : status.isConnected ? (
          <>
            <CircleCheck className="size-4.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="min-w-0 text-foreground wrap-anywhere">Connected{status.email && ` as ${status.email}`}</span>
          </>
        ) : (
          <>
            <TriangleAlert className="size-4.5 shrink-0 text-destructive" />
            <span className="text-foreground">Not connected. Nobody can upload or play recordings until you connect it again.</span>
          </>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button type="button" variant="outline" size="icon" aria-label="Check the connection again" onClick={refresh} disabled={status === null} className="size-10 md:size-9">
          <RefreshCw />
        </Button>
        <Button type="button" variant={status?.isConnected === false ? "default" : "outline"} onClick={connect} disabled={isConnecting} className="h-10 md:h-9">
          {isConnecting && <Loader2 className="animate-spin" />} {status?.isConnected === false ? "Connect" : "Connect again"}
        </Button>
      </div>
    </div>
  );
}
