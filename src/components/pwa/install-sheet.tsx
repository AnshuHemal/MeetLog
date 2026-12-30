"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { EllipsisVertical, Maximize, MonitorDown, Share, Share2, SquarePlus, Zap, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { siteConfig } from "@/config/site";
import type { InstallMethod } from "@/hooks/use-install-app";

interface InstallSheetProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  method: InstallMethod;
  onInstall: () => Promise<boolean>;
}

interface SheetRow {
  icon: LucideIcon;
  text: React.ReactNode;
}

const BENEFITS: SheetRow[] = [
  { icon: Maximize, text: "Opens full screen, without browser bars" },
  { icon: Zap, text: "Hold the icon to start a recording right away" },
  { icon: Share2, text: "Share voice notes and videos to MeetLog from other apps" },
];

const IOS_STEPS: SheetRow[] = [
  { icon: Share, text: <>Tap <strong>Share</strong> in your browser</> },
  { icon: SquarePlus, text: <>Choose <strong>Add to Home Screen</strong></> },
  { icon: Maximize, text: <>Open <strong>MeetLog</strong> from your home screen</> },
];

const MENU_STEPS: SheetRow[] = [
  { icon: EllipsisVertical, text: <>Open your browser&apos;s <strong>menu</strong></> },
  { icon: MonitorDown, text: <>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong></> },
  { icon: Maximize, text: <>Open <strong>MeetLog</strong> from your home screen</> },
];

/** Explains how to put MeetLog on the home screen, or opens the browser's install dialog. */
export function InstallSheet({ isOpen, onOpenChange, method, onInstall }: InstallSheetProps) {
  const canPrompt = method === "prompt";
  const rows = canPrompt ? BENEFITS : method === "ios" ? IOS_STEPS : MENU_STEPS;

  async function handleInstall() {
    onOpenChange(false);
    await onInstall();
  }

  return (
    <Drawer open={isOpen} onOpenChange={onOpenChange}>
      <DrawerContent className="mx-auto max-w-md rounded-t-3xl! border-border bg-card">
        <div className="flex flex-col px-6 pb-6 pt-4">
          <div className="flex items-center gap-4">
            <motion.div
              initial={{ scale: 0.6, rotate: -12, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.1 }}
              className="shrink-0"
            >
              <Image src="/icons/icon-192.png" alt="" width={64} height={64} unoptimized className="drop-shadow-lg" />
            </motion.div>
            <div className="min-w-0">
              <DrawerTitle className="text-lg font-bold tracking-tight">Install {siteConfig.name}</DrawerTitle>
              <DrawerDescription className="text-sm text-muted-foreground">
                {canPrompt ? "No app store needed." : "Three quick taps in your browser."}
              </DrawerDescription>
            </div>
          </div>

          <motion.ol
            initial="hidden"
            animate="visible"
            variants={{ visible: { transition: { staggerChildren: 0.08, delayChildren: 0.18 } } }}
            className="mt-6 space-y-2"
          >
            {rows.map(({ icon: Icon, text }, index) => (
              <motion.li
                key={index}
                variants={{ hidden: { opacity: 0, x: -12 }, visible: { opacity: 1, x: 0 } }}
                className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-3 text-sm text-foreground"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-4.5" />
                </span>
                <span>{text}</span>
              </motion.li>
            ))}
          </motion.ol>

          <div className="mt-6 flex flex-col gap-2 pb-safe">
            {canPrompt && (
              <Button onClick={handleInstall} size="lg" className="h-12 rounded-xl text-base font-semibold">
                Install
              </Button>
            )}
            <Button onClick={() => onOpenChange(false)} variant="ghost" size="lg" className="h-11 rounded-xl text-muted-foreground">
              {canPrompt ? "Not now" : "Close"}
            </Button>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
