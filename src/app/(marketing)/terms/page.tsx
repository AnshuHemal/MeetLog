import type { Metadata } from "next";
import Link from "next/link";
import { FileCheck, Mic, ScrollText, SearchCheck, Wrench } from "lucide-react";
import { ContactLink } from "@/components/marketing/contact-link";
import { LegalPage, type LegalSection } from "@/components/marketing/legal-page";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The rules for using MeetLog: your content, recording permission, fair use and what we can and cannot promise.",
  alternates: { canonical: "/terms" },
};

/** Change this date together with the text. */
const UPDATED_ON = "December 31, 2026";

const PRIVACY_LINK = (
  <Link href="/privacy" className="font-medium text-primary underline-offset-4 hover:underline">Privacy Policy</Link>
);

const SECTIONS: LegalSection[] = [
  {
    id: "agreement",
    title: "Agreeing to these terms",
    content: (
      <>
        <p>By creating an account or using MeetLog, you agree to these terms. If you do not agree, please do not use it.</p>
        <p>You must be at least 18. If you use MeetLog for a company, you confirm that you may accept these terms for it.</p>
      </>
    ),
  },
  {
    id: "account",
    title: "Your account and workspace",
    content: (
      <ul>
        <li>Give correct details and keep your password to yourself. You are responsible for what happens in your account.</li>
        <li>Every member of a workspace can open all of its meetings. Owners and admins decide who belongs to it.</li>
        <li>Tell us quickly if you think someone else is using your account.</li>
      </ul>
    ),
  },
  {
    id: "your-content",
    title: "Your content stays yours",
    content: (
      <p>You keep all rights to your recordings and to what MeetLog makes from them. You allow us to store and process them, and to pass them to the services listed in the {PRIVACY_LINK}, only to provide MeetLog to you.</p>
    ),
  },
  {
    id: "recording",
    title: "Permission to record",
    content: (
      <>
        <p>Laws about recording conversations differ by place, and many require everyone&apos;s permission. <strong>You are responsible for telling people that they are recorded and for having the right to upload the recording.</strong></p>
        <p>The same goes for links: only import videos and files that you are allowed to use.</p>
      </>
    ),
  },
  {
    id: "fair-use",
    title: "Fair use",
    content: (
      <>
        <p>Please do not:</p>
        <ul>
          <li>use MeetLog for anything illegal or to harm, spy on or harass others;</li>
          <li>try to reach accounts, workspaces or recordings that are not yours;</li>
          <li>upload harmful files, overload the service or get around its limits;</li>
          <li>resell MeetLog without our agreement.</li>
        </ul>
      </>
    ),
  },
  {
    id: "ai-results",
    title: "AI makes mistakes",
    content: (
      <p>Transcripts, summaries, tasks and answers are written by AI. They can be wrong, leave things out or name the wrong speaker. Check anything important against the recording, and do not rely on MeetLog for legal, medical, financial or other professional advice.</p>
    ),
  },
  {
    id: "availability",
    title: "Availability and changes",
    content: (
      <p>We work to keep MeetLog running, but it depends on other services and can be slow, limited or unavailable. Features can change or end. Keep your own copy of recordings and transcripts that matter to you; you can export every meeting.</p>
    ),
  },
  {
    id: "other-services",
    title: "Services you connect",
    content: (
      <p>If you connect Slack, Jira, Linear or another service, its own terms apply to what you send there.</p>
    ),
  },
  {
    id: "ending",
    title: "Ending your use",
    content: (
      <p>You can stop at any time and delete your account in Settings. We may pause or close an account that breaks these terms or puts others at risk, and will tell you first where we reasonably can.</p>
    ),
  },
  {
    id: "liability",
    title: "Our responsibility",
    content: (
      <>
        <p>MeetLog is provided as it is, without a guarantee that it is free of errors or fits a particular purpose. As far as the law allows, we are not responsible for indirect losses, such as lost data, profit or business, that come from using it.</p>
        <p>Nothing here takes away rights that the law gives you and that cannot be changed by an agreement.</p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes and contact",
    content: (
      <p>We may update these terms. The new version appears here with a new date, and applies if you keep using MeetLog after that. For questions, contact <ContactLink />.</p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      icon={ScrollText}
      title="Terms of Service"
      intro="The rules for using MeetLog, kept short and in plain words."
      updatedOn={UPDATED_ON}
      highlights={[
        { icon: FileCheck, title: "Your content stays yours", text: "We only use it to provide MeetLog to you." },
        { icon: Mic, title: "Ask before you record", text: "You need the permission of the people in your recording." },
        { icon: SearchCheck, title: "Check what matters", text: "AI makes mistakes. Compare important points with the recording." },
        { icon: Wrench, title: "Provided as it is", text: "Keep your own copy of anything you cannot lose." },
      ]}
      sections={SECTIONS}
    />
  );
}
