import { siteConfig } from "@/config/site";
import { escapeHtml } from "@/lib/meeting-export/html";

/** Words, some of them emphasized. Everything is escaped here, so names can be passed as people typed them. */
export type Words = (string | { strong: string })[];

type Block =
  | { type: "paragraph"; words: Words }
  | { type: "code"; code: string }
  | { type: "button"; label: string; url: string }
  /** Something that is quoted, such as an error. */
  | { type: "box"; text: string };

interface EmailContent {
  heading: string;
  blocks: Block[];
  /** Small print below a line. */
  notes: Words[];
}

/**
 * The colors, corners and fonts of src/app/globals.css. They are written out, because mail programs know
 * neither variables nor oklch(). The dark ones only work in some of them, the others darken by themselves.
 */
const LIGHT = { background: "#ffffff", foreground: "#333333", muted: "#f9fafb", mutedForeground: "#6b7280", border: "#e5e7eb" };
const DARK = { background: "#171717", foreground: "#e5e5e5", muted: "#262626", mutedForeground: "#a3a3a3", border: "#404040" };
const PRIMARY = "#3b82f6";
const SANS = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'JetBrains Mono',Menlo,Consolas,'Courier New',monospace";

const DARK_STYLES = `
    @media (prefers-color-scheme: dark) {
      .page { background-color: ${DARK.background} !important; }
      .text { color: ${DARK.foreground} !important; }
      .note { color: ${DARK.mutedForeground} !important; }
      .box { background-color: ${DARK.muted} !important; border-color: ${DARK.border} !important; }
      .line { border-color: ${DARK.border} !important; }
    }`;

// In its own style element, because some mail programs leave out a whole one when they do not like a part of it
const FONT_STYLES = `
    @font-face { font-family: Inter; font-style: normal; font-weight: 100 900; src: url("${siteConfig.url}/email/inter.woff2") format("woff2"); }`;

const toText = (words: Words) => words.map((word) => (typeof word === "string" ? word : word.strong)).join("");

const toHtml = (words: Words) =>
  words.map((word) => (typeof word === "string" ? escapeHtml(word) : `<strong class="text" style="font-weight:600;color:${LIGHT.foreground};">${escapeHtml(word.strong)}</strong>`)).join("");

const box = (styles: string, content: string) => `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border-collapse:separate;">
            <tr><td class="box text" style="background-color:${LIGHT.muted};border:1px solid ${LIGHT.border};border-radius:6px;color:${LIGHT.foreground};${styles}">${content}</td></tr>
          </table>`;

function renderBlock(block: Block): string {
  switch (block.type) {
    case "paragraph":
      return `
          <p class="text" style="margin:0 0 24px;font-size:15px;line-height:24px;color:${LIGHT.foreground};">${toHtml(block.words)}</p>`;
    case "code": // The space on the left makes up for the one behind the last letter
      return box(`padding:20px 12px 20px 20px;text-align:center;font-family:${MONO};font-size:28px;line-height:32px;font-weight:700;letter-spacing:8px;`, escapeHtml(block.code));
    case "button": // Outlook ignores the padding of links, and takes that of the cell
      return `
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border-collapse:separate;">
            <tr><td bgcolor="${PRIMARY}" style="border-radius:4px;background-color:${PRIMARY};mso-padding-alt:10px 24px;">
              <a href="${escapeHtml(block.url)}" style="display:inline-block;padding:10px 24px;font-size:14px;line-height:20px;font-weight:500;color:#ffffff;text-decoration:none;border-radius:4px;">${escapeHtml(block.label)}</a>
            </td></tr>
          </table>`;
    case "box":
      return box("padding:12px 16px;font-size:14px;line-height:22px;", escapeHtml(block.text));
  }
}

function renderBlockText(block: Block): string {
  switch (block.type) {
    case "paragraph": return toText(block.words);
    case "code": return block.code;
    case "button": return `${block.label}:\n${block.url}`;
    case "box": return block.text;
  }
}

/** The design that all our emails share, and the same content as plain text. */
export function buildEmail({ heading, blocks, notes }: EmailContent): { html: string; text: string } {
  const firstParagraph = blocks.find((block) => block.type === "paragraph");
  const small = `font-size:13px;line-height:20px;color:${LIGHT.mutedForeground};`;
  const link = (path: string, label: string) => `<a class="note" href="${siteConfig.url}${path}" style="color:${LIGHT.mutedForeground};text-decoration:none;">${label}</a>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>${escapeHtml(heading)}</title>
  <style>${DARK_STYLES}
  </style>
  <style>${FONT_STYLES}
  </style>
</head>
<body class="page" style="margin:0;padding:0;background-color:${LIGHT.background};">
  <div style="display:none;max-height:0;overflow:hidden;">${firstParagraph ? escapeHtml(toText(firstParagraph.words)) : ""}</div>
  <table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" style="background-color:${LIGHT.background};">
    <tr><td align="center" style="padding:40px 24px;">
      <!--[if mso]><table role="presentation" width="480" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;table-layout:fixed;font-family:${SANS};text-align:left;word-break:break-word;overflow-wrap:anywhere;">
        <tr><td style="padding:0 0 32px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="padding:0 8px 0 0;"><img src="${siteConfig.url}/email/logo.png" width="28" height="28" alt="" style="display:block;border:0;"></td>
            <td class="text" style="font-size:18px;line-height:28px;font-weight:800;letter-spacing:-0.45px;color:${LIGHT.foreground};">MEET<span style="font-weight:700;color:${PRIMARY};">LOG</span></td>
          </tr></table>
        </td></tr>
        <tr><td>
          <h1 class="text" style="margin:0 0 12px;font-size:22px;line-height:30px;font-weight:700;letter-spacing:-0.5px;color:${LIGHT.foreground};">${escapeHtml(heading)}</h1>${blocks.map(renderBlock).join("")}
        </td></tr>
        <tr><td class="line" style="padding:20px 0 0;border-top:1px solid ${LIGHT.border};">${notes
          .map((words) => `
          <p class="note" style="margin:0 0 8px;${small}">${toHtml(words)}</p>`)
          .join("")}
          <p class="note" style="margin:16px 0 0;${small}">${link("", siteConfig.name)} &nbsp;·&nbsp; ${link("/privacy", "Privacy")} &nbsp;·&nbsp; ${link("/terms", "Terms")}</p>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;

  return { html, text: [heading, ...blocks.map(renderBlockText), ...notes.map(toText)].join("\n\n") };
}
