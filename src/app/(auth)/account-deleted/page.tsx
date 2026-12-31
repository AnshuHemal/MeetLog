import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { FadeIn } from "@/components/motion/fade-in";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Account deleted", robots: { index: false } };

export default function AccountDeletedPage() {
  return (
    <FadeIn className="flex flex-col items-center gap-6 rounded-2xl border border-border bg-card px-8 py-10 text-center shadow-md">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10">
        <CircleCheck className="size-7 text-primary" />
      </div>
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Your account is deleted</h1>
        <p className="text-sm leading-6 text-muted-foreground">So is every workspace that only you used, with its recordings. Thank you for using MeetLog.</p>
      </div>
      <div className="flex w-full flex-col gap-2">
        <Button asChild><Link href="/">Go to the start page</Link></Button>
        <Button asChild variant="ghost"><Link href="/signup">Create a new account</Link></Button>
      </div>
    </FadeIn>
  );
}
