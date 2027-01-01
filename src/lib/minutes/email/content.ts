import { siteConfig } from "@/config/site";
import { buildEmail } from "@/lib/email-layout";
import { escapeHtml } from "@/lib/meeting-export/html";
import type { MinutesContent } from "../export/content";

const CELL = "padding:8px 10px 8px 0;border-bottom:1px solid #e4e4e7;font-size:13px;line-height:1.5;color:#3f3f46;vertical-align:top;overflow-wrap:anywhere;";
const HEADING = "margin:28px 0 4px;font-size:14px;font-weight:700;color:#18181b;";

const toHtml = (text: string) => escapeHtml(text).replace(/\r?\n/g, "<br />");

/** The message of the sender, and below it what most people look for: when it was, and who has to do what. */
export function buildMinutesEmail({ title, facts, sections }: MinutesContent, message: string, senderName: string) {
  const note = `${senderName} sent you this with ${siteConfig.name}. Your answer goes to ${senderName}.`;
  const actions = sections.find(({ place }) => place === "ACTION");
  const tasks = actions?.rows ?? [];
  const total = sections.reduce((count, { rows }) => count + rows.length, 0);

  const html = buildEmail({
    title: `Minutes of Meeting: ${escapeHtml(title)}`,
    width: 600,
    body: `
            <p style="margin:0;font-size:14px;line-height:1.7;color:#27272a;">${toHtml(message)}</p>
            <h2 style="${HEADING}">${escapeHtml(title)}</h2>
            <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
              ${facts.map(({ name, value }) => `<tr><td style="${CELL}width:96px;color:#71717a;">${escapeHtml(stripNumber(name))}</td><td style="${CELL}">${toHtml(value)}</td></tr>`).join("")}
            </table>
            ${
              actions && tasks.length > 0
                ? `<h2 style="${HEADING}">${escapeHtml(stripNumber(actions.heading))}</h2>
            <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
              <tr>${actions.columns.map((name) => `<th align="left" style="${CELL}font-weight:600;color:#71717a;">${escapeHtml(name)}</th>`).join("")}</tr>
              ${tasks.map((row) => `<tr>${row.map((text) => `<td style="${CELL}">${toHtml(text)}</td>`).join("")}</tr>`).join("")}
            </table>`
                : ""
            }
            <p style="margin:24px 0 0;font-size:12px;line-height:1.6;color:#a1a1aa;">${total > 0 ? "All points are in the attached document.<br />" : ""}${escapeHtml(note)}</p>`,
  });

  const text = [
    message,
    "",
    title,
    ...facts.map(({ name, value }) => `${stripNumber(name)}: ${value}`),
    ...(actions && tasks.length > 0 ? ["", stripNumber(actions.heading), ...tasks.map(([task, owner, due]) => `- ${task} (${owner}, ${due})`)] : []),
    "",
    note,
  ].join("\n");

  return { html, text };
}

/** "8. Actionable points" stands on its own here. */
const stripNumber = (heading: string) => heading.replace(/^\d+\. /, "");
