import { AudioLines, FileText, LifeBuoy, Settings, Smartphone, Users, type LucideIcon } from "lucide-react";

export interface HelpQuestion {
  question: string;
  answer: string;
  /** Shown as a numbered list below the answer. */
  steps?: string[];
}

export interface HelpTopic {
  id: string;
  title: string;
  icon: LucideIcon;
  questions: HelpQuestion[];
}

/** Button and screen names here have to match the app. */
export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "getting-started",
    title: "Getting started",
    icon: AudioLines,
    questions: [
      {
        question: "How do I transcribe a meeting?",
        answer: "You need a recording, a link or a microphone.",
        steps: [
          "On a phone, tap the round + button. On a computer, choose Upload Meeting.",
          "Choose File, Link or Record.",
          "Give the meeting a title and start. The transcript opens when it is ready.",
        ],
      },
      {
        question: "Which files can I upload?",
        answer: "Audio and video: MP3, WAV, M4A, MP4, WEBM, MOV and MKV, up to 2 GB or 6 hours.",
      },
      {
        question: "Which links can I import?",
        answer: "YouTube videos, Google Drive files and direct links to an audio or video file. YouTube sometimes blocks automatic downloads. If that happens, upload the file instead. Only import what you are allowed to use.",
      },
      {
        question: "How long does it take, and do I have to wait?",
        answer: "Often a few minutes, and longer for long recordings. Stay on the page until the upload has finished. After that you can close MeetLog: the work continues without you. If a very long recording is still not ready, open MeetLog again to let it continue.",
      },
    ],
  },
  {
    id: "transcripts",
    title: "Transcripts and summaries",
    icon: FileText,
    questions: [
      {
        question: "How do I correct a speaker's name?",
        answer: "Open the meeting and tap the speaker's name above any line. Type the right name and save it. It changes everywhere in that meeting.",
      },
      {
        question: "How do I rename a meeting?",
        answer: "Open the meeting and tap the pencil next to its title. Or open Meetings, tap the three dots on the meeting and choose Rename. The new title appears everywhere, also in search, Analytics and AI answers. Viewers cannot rename meetings.",
      },
      {
        question: "Can I fix a mistake in the text?",
        answer: "Yes. Use the pencil next to a line, change the text and save it. If much of the transcript is wrong, choose Re-transcribe at the top of the meeting to have it written again.",
      },
      {
        question: "What are Summary, Chapters, Ask AI and Actions?",
        answer: "Summary is the short version. Chapters lets you jump to a topic. Ask AI answers questions about that meeting. Actions lists the tasks that were found. AI can be wrong, so check important points against the recording.",
      },
      {
        question: "How do I ask about several meetings at once?",
        answer: "Open Ask AI in the menu and write your question, in any language. The AI looks for the right meetings by itself and shows where each part of the answer was said. You can ask follow-up questions such as \"who said that?\". For one question it reads up to about six hours of meetings in full and the summaries of the others, so name the meeting or the period if you know it. Other members cannot see your chat.",
      },
      {
        question: "Why do I not see people under Speaking time in Analytics?",
        answer: "People are only added up across meetings once they have a name, because \"Speaker 1\" is somebody else in every meeting. Open a meeting, tap a speaker and type the name. Use the same spelling in every meeting. Until then, Analytics shows who spoke most in each single meeting.",
      },
      {
        question: "How do I change, add or delete a task?",
        answer: "Open Tasks and tap a task to change its text, person, due date or priority. New task adds your own. You can do the same in a meeting, under Actions. A deleted task can be brought back for a few seconds with Undo. When you create a summary again, the AI only replaces tasks that nobody has touched.",
      },
      {
        question: "How do I save or print a transcript?",
        answer: "Open the meeting and choose Export. You can save it as a Word document, a PDF or a Markdown file, with the transcript, the summary and the tasks.",
      },
    ],
  },
  {
    id: "sharing",
    title: "Sharing and privacy",
    icon: Users,
    questions: [
      {
        question: "How do I share a meeting with someone who has no account?",
        answer: "Anyone who has the link can read and play the meeting, so share it with care.",
        steps: ["Open the meeting and choose Share.", "Turn on Public Access.", "Copy the link and send it. Turn Public Access off to stop the link."],
      },
      {
        question: "Who can see my meetings?",
        answer: "Every member of your workspace can open its meetings. Viewers can only read. Members can also upload, edit and delete. Owners and admins can also change the integrations and the name of the workspace, and only owners can delete it.",
      },
      {
        question: "How do I delete a meeting?",
        answer: "This also deletes the recording and cannot be undone. Viewers cannot delete meetings.",
        steps: ["Open Meetings and tap the three dots on the meeting.", "Choose Delete recording and confirm."],
      },
    ],
  },
  {
    id: "account",
    title: "Your account and workspace",
    icon: Settings,
    questions: [
      {
        question: "How do I change my name or password?",
        answer: "Open Settings, change it and choose Save. If you forgot your password, get a code by email there. A new password signs you out on all your other devices.",
      },
      {
        question: "How do I rename my workspace?",
        answer: "Open Settings and change the name under Workspace. Links to your meetings keep working. Only owners and admins can do this.",
      },
      {
        question: "How do I delete my workspace or my account?",
        answer: "Both are at the end of Settings. MeetLog first shows what will be deleted, and it cannot be undone. If others use a workspace that you own, it stays and one of them becomes the owner.",
      },
    ],
  },
  {
    id: "phone",
    title: "MeetLog on your phone",
    icon: Smartphone,
    questions: [
      {
        question: "How do I install the app?",
        answer: "MeetLog installs from your browser, without an app store.",
        steps: [
          "On an iPhone, open MeetLog in Safari, tap Share and choose Add to Home Screen.",
          "On Android, open MeetLog in Chrome, open More and tap Install app.",
          "Open MeetLog from its new icon.",
        ],
      },
      {
        question: "How do I get a notification when a transcript is ready?",
        answer: "Open More and turn on Notifications, then allow them. A test message arrives right away. On an iPhone, first install the app and open it from the home screen.",
      },
      {
        question: "Why do notifications not arrive?",
        answer: "Check that Notifications is still on under More, because signing out turns it off. If it says that notifications are blocked, allow them for MeetLog in your phone's settings. Focus and battery saving modes can also hold them back.",
      },
      {
        question: "Can I send a voice note to MeetLog from another app?",
        answer: "On Android, yes: install MeetLog, then use Share in the other app and choose MeetLog. iPhones do not allow this for web apps, so save the file first and upload it.",
      },
    ],
  },
  {
    id: "problems",
    title: "Solving problems",
    icon: LifeBuoy,
    questions: [
      {
        question: "My transcription failed. What now?",
        answer: "MeetLog already tried again by itself. Open the meeting and choose Retry Transcription. If it fails again, check that the recording plays and has clear speech, then choose Upload Different Audio.",
      },
      {
        question: "I did not get the code by email.",
        answer: "Wait a minute, then look in your spam folder. You can ask for a new code on the same screen. A code works for 10 minutes.",
      },
      {
        question: "The microphone does not work.",
        answer: "Your browser needs permission. Open the settings of the MeetLog site in your browser, set Microphone to Allow and reload the page.",
      },
    ],
  },
];
