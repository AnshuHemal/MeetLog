export const siteConfig = {
  name: "MeetLog",
  tagline: "Turns hours of meetings into minutes of reading",

  description:
    "MeetLog is a modern meeting transcription and intelligence platform built for business analysts and fast-moving teams. Upload your meeting recordings to automatically generate speaker-diarized transcripts, high-quality summaries, and structured action items using AI.",

  shortDescription:
    "Automated meeting transcription, speaker diarization, and AI-generated meeting insights.",

  url: process.env.NEXT_PUBLIC_APP_URL ?? "https://meetlog--web.vercel.app",

  /** Next to links in chats and social networks. Drawn by `npm run og:image`. */
  ogImage: {
    url: "/og.png",
    width: 1200,
    height: 630,
    type: "image/png",
    alt: "MeetLog turns hours of meetings into minutes of reading",
  },

  titleTemplate: "%s | MeetLog",

  keywords: [
    "meeting transcription",
    "speaker diarization",
    "meeting summary",
    "action items tracker",
    "speech to text",
    "sarvam ai",
    "business analyst tools",
    "meeting assistant",
    "audio transcriber",
    "transcript editor",
    "ai note taker",
    "meetlog",
  ],

  /** Shown to the public on the help, privacy and terms pages, and when a transcription fails. */
  contactEmail: "contact@meetlog.com",

  author: {
    name: "MeetLog",
    url: "https://meetlog--web.vercel.app",
  },

  links: {
    github: "https://github.com/meetlog-app",
    twitter: "https://twitter.com/meetlog_app",
  },

  social: {
    twitter: "https://twitter.com/meetlog_app",
    github: "https://github.com/meetlog-app",
  },
} as const;

export type SiteConfig = typeof siteConfig;
