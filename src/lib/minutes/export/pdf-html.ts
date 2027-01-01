import { escapeHtml } from "@/lib/meeting-export/html";
import { PDF_CONTENT_WIDTH, type PdfLook } from "@/lib/meeting-export/pdf";
import type { PointText } from "../sections";
import type { ContentBlock, ContentSection, MinutesContent } from "./content";

/** One inch around the text, and the free font that has the same size as Calibri. */
export const PDF_LOOK: PdfLook = { margin: 25.4, font: "Carlito" };

/**
 * The MOM as HTML for createPdf(), in the look of the Word document. Every part that must not be
 * cut in half has the class "pdf-slice-item". The styles are on the elements, because html2canvas
 * understands little else. 11 points are 19 pixels here.
 */
const FONT = "font-family: 'Carlito', 'Calibri', 'Nirmala UI', 'Noto Sans', sans-serif;";
const BOX_FONT = "font-family: 'Segoe UI Symbol', 'Apple Symbols', 'Noto Sans Symbols 2', sans-serif;";
const TEXT = `${FONT} font-size: 19px; line-height: 1.32; color: #000000; overflow-wrap: anywhere;`;
const LINE = "1px solid #000000";
const INDENT = 62;
const MARK_WIDTH = 31;

const DETAIL_WIDTHS = [148, PDF_CONTENT_WIDTH - 148];
const ACTION_WIDTHS = [54, PDF_CONTENT_WIDTH - 54 - 156 - 166, 156, 166];

const toHtml = (text: string) => escapeHtml(text).replace(/\r?\n/g, "<br>");
const bold = (html: string) => `<span style="font-weight: 700;">${html}</span>`;
const block = (html: string, style = "") => `<div class="pdf-slice-item" style="${style}">${html}</div>`;

export function buildPdfHtml({ title, byline, summary, details, sections }: MinutesContent): string {
  return `<div style="${TEXT}">
    ${block(`<h1 style="margin: 0; padding-bottom: 10px; font-size: 27.5px; line-height: 1.25; font-weight: 700;">${toHtml(title)}</h1>${byline && `<div style="padding-bottom: 14px;">${escapeHtml(byline)}</div>`}`)}
    ${summary.map((text) => block(toHtml(text), "padding-bottom: 14px;")).join("")}
    ${withHeading(details.heading, buildTable(DETAIL_WIDTHS, [details.columns, ...details.rows], true))}
    ${details.project ? block(toHtml(`Project: ${details.project}`), "padding-top: 10px;") : ""}
    ${sections.map(buildSection).join("")}
  </div>`;
}

/** A heading inside the section is also in one part with what follows. */
function buildSection({ heading, blocks }: ContentSection): string {
  const parts = blocks.flatMap((content, index) => {
    const [first, ...others] = buildBlock(content);
    const before = blocks[index - 1];
    return content.type === "subheading" ? [] : [(before?.type === "subheading" ? buildSubheading(before.text) : "") + first, ...others];
  });
  return withHeading(heading, parts);
}

const buildSubheading = (text: string) => `<h3 style="margin: 0; padding: 8px 0 7px; font-size: 19px; line-height: 1.32; font-weight: 700;">${escapeHtml(text)}</h3>`;

/** A heading is in one part with what follows, so that it never stands alone at the end of a page. */
const withHeading = (heading: string, [first, ...others]: string[]) =>
  `${block(`<h2 style="margin: 0; padding: 22px 0 9px; font-size: 22.5px; line-height: 1.25; font-weight: 700;">${escapeHtml(heading)}</h2>${first}`)}${others.map((part) => block(part)).join("")}`;

/** Parts that can stand on different pages. */
function buildBlock(content: ContentBlock): string[] {
  switch (content.type) {
    case "subheading":
      return [buildSubheading(content.text)];
    case "actions":
      return buildTable(ACTION_WIDTHS, [content.columns, ...content.rows]);
    case "checklist":
      // The last character keeps phones from drawing the box as a colorful emoji
      return content.points.map(({ text, isDone }) => buildListItem("•", `<span style="${BOX_FONT} font-size: 17px;">${isDone ? "&#9746;" : "&#9744;"}&#65038;</span> ${toHtml(text)}`));
    case "list":
      return content.points.map((point, index) => buildListItem(content.isNumbered ? `${index + 1}.` : "•", buildPoint(point)) + point.details.map((detail) => buildListItem("o", toHtml(detail), INDENT * 2)).join(""));
  }
}

const buildPoint = ({ lead, rest }: PointText) => [lead && bold(toHtml(lead)), toHtml(rest)].filter(Boolean).join(" ");

const buildListItem = (mark: string, html: string, indent = INDENT) =>
  `<div style="display: flex; padding: 0 0 8px ${indent - MARK_WIDTH}px;"><div style="flex: 0 0 ${MARK_WIDTH}px;">${mark}</div><div style="flex: 1; min-width: 0;">${html}</div></div>`;

/** One part for each row, and the header together with the first. */
function buildTable(widths: number[], rows: string[][], hasNames = false): string[] {
  const [header, first, ...others] = rows.map((texts, row) => {
    const cells = texts.map((text, column) => {
      const html = hasNames && row > 0 && column === 0 ? bold(toHtml(text)) : toHtml(text);
      const style = `box-sizing: border-box; flex: 0 0 ${widths[column]}px; width: ${widths[column]}px; padding: 5px 9px; border-right: ${LINE}; ${column === 0 ? `border-left: ${LINE};` : ""}`;
      return `<div style="${style}">${html}</div>`;
    });
    return `<div style="display: flex; border-bottom: ${LINE}; ${row === 0 ? `border-top: ${LINE}; background: #f2f2f2;` : ""}">${cells.join("")}</div>`;
  });
  return [header + first, ...others];
}
