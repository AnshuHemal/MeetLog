import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { LAUNCH_URL, PWA_COLORS, SHARE_FIELDS, SHARE_TARGET_URL } from "@/config/pwa";
import { launchUrl } from "@/lib/pwa/launch-targets";

const shortcutIcon = (name: string) => [{ src: `/icons/shortcut-${name}.png`, sizes: "192x192", type: "image/png" }];

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: siteConfig.shortDescription,
    lang: "en",
    dir: "ltr",
    start_url: LAUNCH_URL,
    scope: "/",
    display: "standalone",
    background_color: PWA_COLORS.splash,
    theme_color: PWA_COLORS.splash,
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/monochrome-512.png", sizes: "512x512", type: "image/png", purpose: "monochrome" }, // Android's themed icons
    ],
    // Shown in Android's install dialog. Sample data only.
    screenshots: [
      { src: "/screenshots/meeting.jpg", sizes: "780x1688", type: "image/jpeg", form_factor: "narrow", label: "Transcript with speakers and player" },
      { src: "/screenshots/insights.jpg", sizes: "780x1688", type: "image/jpeg", form_factor: "narrow", label: "AI summary of a meeting" },
      { src: "/screenshots/record.jpg", sizes: "780x1688", type: "image/jpeg", form_factor: "narrow", label: "Recording a meeting" },
      { src: "/screenshots/desktop.jpg", sizes: "1440x900", type: "image/jpeg", form_factor: "wide", label: "Meeting with transcript and summary" },
    ],
    shortcuts: [
      { name: "Record a meeting", short_name: "Record", url: launchUrl("record"), icons: shortcutIcon("record") },
      { name: "Upload a recording", short_name: "Upload", url: launchUrl("upload"), icons: shortcutIcon("upload") },
      { name: "Meetings", url: launchUrl("meetings"), icons: shortcutIcon("meetings") },
      { name: "Ask AI", url: launchUrl("ask"), icons: shortcutIcon("ask") },
    ],
    // Lets Android's share menu send a voice note, video or link straight to MeetLog.
    share_target: {
      action: SHARE_TARGET_URL,
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: SHARE_FIELDS.title,
        text: SHARE_FIELDS.text,
        url: SHARE_FIELDS.link,
        files: [
          {
            name: SHARE_FIELDS.recording,
            accept: ["audio/*", "video/*", ".mp3", ".m4a", ".wav", ".ogg", ".opus", ".aac", ".flac", ".mp4", ".mov", ".webm", ".mkv"],
          },
        ],
      },
    },
  };
}
