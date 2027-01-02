import type { Metadata } from "next";
import { Ban, Cpu, ShieldCheck, Trash2, Users } from "lucide-react";
import { ContactLink } from "@/components/marketing/contact-link";
import { LegalPage, type LegalSection } from "@/components/marketing/legal-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What MeetLog collects, which services process your recordings, who can see them and how to delete them.",
  alternates: { canonical: "/privacy" },
};

/** Change this date together with the text. */
const UPDATED_ON = "January 2, 2027";

const SERVICES = [
  { name: "Google Gemini", purpose: "Writes transcripts, summaries, minutes, chapters and tasks, suggests who is speaking, and answers your questions", data: "Recordings, transcripts, questions, the words in your dictionary, and the names of people in your workspace when it suggests who is speaking" },
  { name: "Backblaze B2", purpose: "Stores recordings", data: "Recordings" },
  { name: "Google Drive", purpose: "Stores older recordings", data: "Recordings" },
  { name: "YouTube", purpose: "Plays the video of a meeting that was made from a YouTube link", data: "Your device connects to YouTube when you open that meeting" },
  { name: "Neon", purpose: "Database", data: "Account details, transcripts, summaries, tasks" },
  { name: "Vercel", purpose: "Runs the website and counts page visits", data: "Everything passes through it; visit statistics" },
  { name: "Gmail", purpose: "Sends our emails, and keeps a copy of them", data: "Email addresses and the message, with the minutes you send" },
  { name: "Google, Apple, Mozilla or Microsoft", purpose: "Deliver notifications, if you turn them on", data: "An address for your device; the message is encrypted" },
];

const SECTIONS: LegalSection[] = [
  {
    id: "what-we-collect",
    title: "What we collect",
    content: (
      <ul>
        <li><strong>Your account:</strong> name, email address and, if you sign in with Google or GitHub, your profile picture. A password is only stored in scrambled form.</li>
        <li><strong>Your meetings:</strong> the recordings you upload, record or import, and everything made from them: transcripts, when a meeting was and who was there, summaries, chapters, tasks, notes, and your questions to the AI with its answers.</li>
        <li><strong>Technical details:</strong> the IP address and browser of each sign-in, which pages are visited and how fast they load.</li>
        <li><strong>Notifications:</strong> if you turn them on, an address that lets us reach that device.</li>
      </ul>
    ),
  },
  {
    id: "how-we-use-it",
    title: "How we use it",
    content: (
      <>
        <p>We use your data to transcribe and summarize your meetings, show them to your workspace, answer your questions, send you codes and notifications, keep accounts safe and fix problems.</p>
        <p>We do not sell your data, and there is no advertising in MeetLog.</p>
      </>
    ),
  },
  {
    id: "services",
    title: "Services that process your data",
    content: (
      <>
        <p>MeetLog relies on these companies. Each one receives only what it needs for its part, and some of them process data outside your country.</p>
        <dl className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card text-sm leading-6">
          {SERVICES.map(({ name, purpose, data }) => (
            <div key={name} className="grid gap-1 px-4 py-3 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
              <dt className="font-semibold text-foreground">{name}</dt>
              <dd>
                {purpose}.
                <span className="block text-xs leading-5">Receives: {data}</span>
              </dd>
            </div>
          ))}
        </dl>
      </>
    ),
  },
  {
    id: "ai",
    title: "What the AI services may do with it",
    content: (
      <>
        <p>MeetLog uses Google&apos;s free Gemini plan. Under Google&apos;s terms for that plan, Google may use what it receives to improve its products, and people working for Google may read or listen to parts of it.</p>
        <p><strong>Please do not upload meetings with confidential or sensitive information</strong>, such as health details, passwords or trade secrets.</p>
        <p>You can read <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline-offset-4 hover:underline">Google&apos;s terms for Gemini</a> yourself.</p>
      </>
    ),
  },
  {
    id: "who-can-see",
    title: "Who can see your meetings",
    content: (
      <ul>
        <li><strong>Your workspace:</strong> every member can open all of its meetings, and sees the names and email addresses of the other members.</li>
        <li><strong>People you invite:</strong> they get an email with your name and the name of the workspace. We keep their address until you cancel the invitation or delete the workspace.</li>
        <li><strong>People with a share link:</strong> if a member turns on Public Access for a meeting, anyone with the link can read and play it without signing in. Turning it off stops the link.</li>
        <li><strong>People you email the minutes to:</strong> they get them as a document that they can keep and pass on. We save their names and addresses, so that members of your workspace can see who got which version and do not have to enter them again.</li>
        <li><strong>Us:</strong> the people who run MeetLog can reach stored data when that is needed to keep the service working or to help you.</li>
      </ul>
    ),
  },
  {
    id: "other-people",
    title: "Other people in your recordings",
    content: (
      <p>Recordings contain the voices and words of others. Tell everyone that you are recording and get their permission where the law asks for it. If you are in someone else&apos;s recording and want it removed, ask that person first, or contact us.</p>
    ),
  },
  {
    id: "cookies",
    title: "Cookies and browser storage",
    content: (
      <>
        <p>We only use what the app needs: a cookie that keeps you signed in for up to 7 days, and small settings such as your theme, your last workspace and whether this device gets notifications.</p>
        <p>There are no advertising cookies, and our visit statistics work without cookies.</p>
      </>
    ),
  },
  {
    id: "deleting",
    title: "How long we keep it, and how to delete it",
    content: (
      <>
        <p>We keep your data until you delete it. Deleting a meeting from the Meetings list removes its transcript, summary, tasks and the recording itself. This cannot be undone. Answers from Ask AI that mention the meeting stay until you clear that conversation, and backup copies can remain for a short time.</p>
        <p>You can delete your account in Settings, and owners can delete a whole workspace there, with all its meetings and recordings. If others use a workspace that you own, it stays and one of them becomes the owner. To get a copy of your data or have it corrected, contact <ContactLink />.</p>
      </>
    ),
  },
  {
    id: "security",
    title: "How we protect it",
    content: (
      <p>Connections to MeetLog are encrypted, each person only reaches the workspaces they belong to, and recordings can only be played by people with access to the meeting. No service can promise perfect security, so please use a strong password and share links with care.</p>
    ),
  },
  {
    id: "age",
    title: "Age",
    content: <p>MeetLog is made for work and is not meant for anyone under 18.</p>,
  },
  {
    id: "changes",
    title: "Changes and contact",
    content: (
      <p>If this policy changes, the new version appears here with a new date. For any question about your data, contact <ContactLink />.</p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      icon={ShieldCheck}
      title="Privacy Policy"
      intro="What happens to your recordings and your personal data, in plain words."
      updatedOn={UPDATED_ON}
      highlights={[
        { icon: Users, title: "Visible to your workspace", text: "Only members can open a meeting, unless one of them shares a link." },
        { icon: Cpu, title: "Processed by AI", text: "Google Gemini listens to the recording to write it down. Do not upload secrets." },
        { icon: Ban, title: "No ads, no selling", text: "Your data is used to run MeetLog, not to advertise to you." },
        { icon: Trash2, title: "Yours to delete", text: "Delete a meeting, a workspace or your whole account, recordings included." },
      ]}
      sections={SECTIONS}
    />
  );
}
