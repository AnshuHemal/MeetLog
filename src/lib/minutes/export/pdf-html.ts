import { escapeHtml } from "@/lib/meeting-export/html";
import type { ContentSection, MinutesContent } from "./content";

/**
 * The MOM as HTML for createPdf(), in the look of the Word document. Every part that must not be
 * cut in half has the class "pdf-slice-item". The styles are on the elements, because html2canvas
 * understands little else.
 */
const FONT = "font-family: 'Poppins', 'Nirmala UI', 'Noto Sans', sans-serif;";
const TEXT = `${FONT} font-size: 14px; line-height: 1.6; color: #1e293b; overflow-wrap: anywhere;`;
const MUTED = "color: #64748b;";
const LINE = "border-bottom: 1px solid #cbd5e1;";
const FILL = "background: #f1f5f9; font-weight: 600;";
const CELL = "box-sizing: border-box; padding: 7px 9px;";

const toHtml = (text: string) => escapeHtml(text).replace(/\r?\n/g, "<br>");

export function buildPdfHtml({ title, status, facts, sections }: MinutesContent): string {
  return `<div style="${TEXT}">
    <div class="pdf-slice-item" style="padding-bottom: 16px;">
      <div style="font-size: 12px; font-weight: 600; letter-spacing: 1px; ${MUTED}">MINUTES OF MEETING</div>
      <div style="font-size: 27px; line-height: 1.35; font-weight: 700; color: #0f172a;">${toHtml(title)}</div>
      <div style="${MUTED}">${escapeHtml(status)}</div>
    </div>
    ${facts.map(({ name, value }, index) => buildRow([name, value], [162, 618], { fillFirst: true, isFirst: index === 0 })).join("")}
    ${sections.map(buildSection).join("")}
  </div>`;
}

/** The heading is in one part with what follows, so that it never stands alone at the end of a page. */
function buildSection({ heading, columns, rows }: ContentSection): string {
  const title = `<h2 style="margin: 0; padding: 24px 0 8px; font-size: 18px; line-height: 1.4; font-weight: 700; color: #0f172a;">${escapeHtml(heading)}</h2>`;
  if (rows.length === 0) return `<div class="pdf-slice-item">${title}<div style="${MUTED}">None</div></div>`;

  if (columns.length === 0) {
    const items = rows.map(([text], index) => `<div style="display: flex; padding-bottom: 6px;"><div style="flex: 0 0 30px;">${index + 1}.</div><div style="flex: 1; min-width: 0;">${toHtml(text)}</div></div>`);
    return items.map((item, index) => `<div class="pdf-slice-item">${index === 0 ? title : ""}${item}</div>`).join("");
  }

  const details = columns.length - 1;
  const widths = [46, 780 - 46 - details * 170, ...Array<number>(details).fill(170)];
  const header = `<div style="display: flex; ${FILL} ${LINE} border-top: 1px solid #cbd5e1;">${["No.", ...columns].map((name, index) => buildCell(name, widths[index])).join("")}</div>`;
  const [first, ...others] = rows.map((row, index) => [`${index + 1}`, ...row]);
  return `<div class="pdf-slice-item">${title}${header}${buildCells(first, widths)}</div>${others.map((row) => buildRow(row, widths)).join("")}`;
}

const buildCell = (text: string, width: number, style = "") => `<div style="${CELL} flex: 0 0 ${width}px; width: ${width}px; ${style}">${toHtml(text)}</div>`;

const buildCells = (texts: string[], widths: number[], fillFirst = false) =>
  `<div style="display: flex; ${LINE}">${texts.map((text, index) => buildCell(text, widths[index], fillFirst && index === 0 ? FILL : "")).join("")}</div>`;

const buildRow = (texts: string[], widths: number[], { fillFirst = false, isFirst = false } = {}) =>
  `<div class="pdf-slice-item" style="${isFirst ? "border-top: 1px solid #cbd5e1;" : ""}">${buildCells(texts, widths, fillFirst)}</div>`;
