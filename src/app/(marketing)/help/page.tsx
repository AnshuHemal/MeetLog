import type { Metadata } from "next";
import { CircleHelp, Mail } from "lucide-react";
import { ContactLink } from "@/components/marketing/contact-link";
import { PageHero } from "@/components/marketing/page-hero";
import { HelpCenter } from "./_components/help-center";

export const metadata: Metadata = {
  title: "Help",
  description: "Answers about uploading recordings, correcting transcripts, sharing meetings, the phone app and solving problems.",
  alternates: { canonical: "/help" },
};

export default function HelpPage() {
  return (
    <>
      <PageHero icon={CircleHelp} title="How can we help?" intro="Short answers to the most common questions about MeetLog." />
      <HelpCenter />
      <div className="mx-auto w-full max-w-3xl px-4 pb-14 sm:px-6">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-muted/30 px-6 py-8 text-center sm:flex-row sm:text-left">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Mail className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground">Still stuck?</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Contact <ContactLink /> and say what you were doing and what you saw.</p>
          </div>
        </div>
      </div>
    </>
  );
}
