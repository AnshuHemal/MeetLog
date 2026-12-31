"use client";

import { Bell, BellOff } from "lucide-react";
import { useNotifications, type NotificationStatus } from "@/components/notifications/notifications-provider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const HINTS: Record<NotificationStatus, string | null> = {
  hidden: null,
  "needs-install": "Install the app first",
  blocked: "Blocked in your device settings",
  off: null,
  on: null,
};

interface NotificationSwitchProps {
  className?: string;
  iconClassName?: string;
  /** Called before the install instructions open, so that a menu can close first. */
  onInstallNeeded?: () => void;
}

/** Menu row that turns notifications on or off for this device. */
export function NotificationSwitch({ className, iconClassName, onInstallNeeded }: NotificationSwitchProps) {
  const { status, isBusy, hasFailed, turnOn, turnOff } = useNotifications();
  if (status === "hidden") return null;

  const hint = hasFailed ? "That didn't work. Please try again." : HINTS[status];
  const Icon = status === "blocked" ? BellOff : Bell;

  function handleChange(isOn: boolean) {
    if (status === "needs-install") onInstallNeeded?.();
    void (isOn ? turnOn() : turnOff());
  }

  return (
    <label className={cn("flex cursor-pointer items-center", status === "blocked" && "cursor-default", className)}>
      <Icon className={cn("size-4 shrink-0", iconClassName)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate">Notifications</span>
        {hint && <span className="block truncate text-xs font-normal text-muted-foreground">{hint}</span>}
      </span>
      <Switch
        checked={status === "on"}
        disabled={isBusy || status === "blocked"}
        onCheckedChange={handleChange}
        aria-label="Notifications"
      />
    </label>
  );
}
