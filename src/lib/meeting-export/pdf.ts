import type { jsPDF } from "jspdf";

/**
 * Draws HTML into an A4 PDF. The browser draws the text, because jsPDF cannot write Hindi and
 * other scripts by itself. Each page is a picture of its own: browsers leave a picture empty when
 * it is as tall as a whole long meeting.
 *
 * Elements with the class "pdf-slice-item" are never cut in half, and one with data-break="true"
 * starts a new page. They must not be inside each other.
 */

const PAGE = { width: 210, height: 297 }; // Millimeters
/** CSS pixels, whatever the margin is. */
export const PDF_CONTENT_WIDTH = 780;
const SHARPNESS = 2;
const JPEG_QUALITY = 0.75; // Looks the same as 0.95 at half the size

/** From Google Fonts, with the weights each of them has. */
const FONTS = { Poppins: [400, 500, 600, 700], Carlito: [400, 700] };
const FONT_WAIT_MS = 5000;

/**
 * html2canvas finds the height of a font with a hidden picture next to some text. Tailwind puts
 * every picture on a line of its own, and all text would be drawn a few pixels too low.
 */
const MEASURING_FIX = 'body > div[style^="visibility: hidden"] > img { display: inline !important; }';

export interface PdfLook {
  /** Millimeters. */
  margin: number;
  font: keyof typeof FONTS;
}

const STANDARD_LOOK: PdfLook = { margin: 16, font: "Poppins" };

/** How the pixels of the HTML lie on the page. */
interface Layout {
  margin: number;
  pixelsPerMm: number;
  /** Of the part inside the margins, in pixels. */
  pageHeight: number;
}

function getLayout(margin: number): Layout {
  const pixelsPerMm = PDF_CONTENT_WIDTH / (PAGE.width - margin * 2);
  return { margin, pixelsPerMm, pageHeight: Math.floor((PAGE.height - margin * 2) * pixelsPerMm) };
}

export interface PdfBlock {
  top: number;
  bottom: number;
  startsPage: boolean;
  isHeading: boolean;
}

/** Decides which blocks go on which page. Returns the index of the first block of each page. */
export function planPages(blocks: PdfBlock[], pageHeight: number): number[] {
  if (blocks.length === 0) return [];
  const starts = [0];
  if (blocks[blocks.length - 1].bottom - blocks[0].top <= pageHeight) return starts; // A short document stays on one page

  for (let index = 1; index < blocks.length; index++) {
    const start = starts[starts.length - 1];
    const block = blocks[index];
    if (!block.startsPage && block.bottom - blocks[start].top <= pageHeight) continue;

    // A heading at the end of a page belongs to what follows, if both fit on one page
    let first = index;
    const canMove = (heading: number) => heading > start && blocks[heading].isHeading && block.bottom - blocks[heading].top <= pageHeight;
    while (!block.startsPage && canMove(first - 1)) first--;
    starts.push(first);
  }
  return starts;
}

export async function createPdf(html: string, onPage: (page: number, pages: number) => void, { margin, font } = STANDARD_LOOK): Promise<jsPDF> {
  const layout = getLayout(margin);
  const { pixelsPerMm, pageHeight } = layout;
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);

  // Apart from the app, whose colors html2canvas cannot read
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed; left:-10000px; top:0; width:${PDF_CONTENT_WIDTH}px; height:${pageHeight}px; border:0;`;
  document.body.appendChild(frame);
  const measuringFix = document.createElement("style");
  measuringFix.textContent = MEASURING_FIX;
  document.head.appendChild(measuringFix);
  let fontStyles: HTMLStyleElement[] = [];

  try {
    const page = frame.contentDocument!;
    page.open();
    page.write('<!doctype html><html lang="en"><head></head><body style="margin:0; background:#ffffff;"></body></html>');
    page.close();

    const content = page.createElement("div");
    content.style.width = `${PDF_CONTENT_WIDTH}px`;
    content.innerHTML = html;
    page.body.appendChild(content);
    // The frame measures the text, but html2canvas draws it in the page itself. Both need the font.
    fontStyles = await addFont(font, [page, document], html);

    const origin = content.getBoundingClientRect().top;
    const elements = [...content.querySelectorAll<HTMLElement>(".pdf-slice-item")];
    const blocks = elements.map((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return {
        top: top - origin,
        bottom: bottom - origin,
        startsPage: element.dataset.break === "true",
        isHeading: element.matches("h2, h3, h4, :has(> h2)"),
      };
    });
    const starts = planPages(blocks, pageHeight);
    elements.forEach((element, index) => (element.dataset.index = String(index)));
    content.remove();

    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    let isFirst = true;
    for (const [pageIndex, start] of starts.entries()) {
      onPage(pageIndex + 1, starts.length);
      const part = copyBlocks(content, start, starts[pageIndex + 1] ?? elements.length);
      page.body.replaceChildren(part);

      // From the first to the last block, without the space around them
      const shown = part.querySelectorAll(".pdf-slice-item");
      const from = shown[0].getBoundingClientRect().top - part.getBoundingClientRect().top;
      const to = shown[shown.length - 1].getBoundingClientRect().bottom - part.getBoundingClientRect().top;

      // More than once only for a single block that is taller than a page
      for (let y = from; to - y > 2; y += pageHeight) {
        const partHeight = Math.min(pageHeight, Math.ceil(to - y));
        const canvas = await html2canvas(part, { scale: SHARPNESS, y, height: partHeight, logging: false, backgroundColor: "#ffffff" });
        if (!isFirst) pdf.addPage();
        isFirst = false;
        pdf.addImage(canvas.toDataURL("image/jpeg", JPEG_QUALITY), "JPEG", margin, margin, PDF_CONTENT_WIDTH / pixelsPerMm, partHeight / pixelsPerMm);
        addHiddenText(pdf, part, y, partHeight, layout);
      }
    }
    return pdf;
  } finally {
    frame.remove();
    measuringFix.remove();
    fontStyles.forEach((style) => style.remove());
  }
}

const POINTS_PER_MM = 72 / 25.4;
/** Letters end above the bottom of their line. */
const BASELINE = 0.76;

interface TextLine {
  text: string;
  left: number;
  right: number;
  top: number;
  height: number;
}

/** Lies on the picture, so that words can be found, marked and copied. */
function addHiddenText(pdf: jsPDF, part: HTMLElement, top: number, height: number, { margin, pixelsPerMm }: Layout): void {
  const origin = part.getBoundingClientRect();
  const texts = part.ownerDocument.createTreeWalker(part, NodeFilter.SHOW_TEXT);
  pdf.setFont("helvetica", "normal");

  while (texts.nextNode()) {
    for (const line of readLines(texts.currentNode as Text)) {
      const y = line.top - origin.top - top;
      if (y < 0 || y >= height) continue;
      pdf.setFontSize((line.height / pixelsPerMm) * POINTS_PER_MM * BASELINE);
      pdf.text(line.text, margin + (line.left - origin.left) / pixelsPerMm, margin + (y + line.height * BASELINE) / pixelsPerMm, {
        renderingMode: "invisible",
        horizontalScale: (line.right - line.left) / pixelsPerMm / pdf.getTextWidth(line.text),
      });
    }
  }
}

/** The lines into which the browser has broken a text. */
function readLines(node: Text): TextLine[] {
  const lines: TextLine[] = [];
  const range = node.ownerDocument.createRange();
  for (const { 0: word, index } of node.data.matchAll(/\S+/g)) {
    const text = toPlainLetters(word);
    range.setStart(node, index);
    range.setEnd(node, index + word.length);
    const { left, right, top, width, height } = range.getBoundingClientRect();
    if (!text || width === 0) continue;

    const line = lines.at(-1);
    if (line && Math.abs(line.top - top) < 1) {
      line.text += ` ${text}`;
      line.right = right;
    } else lines.push({ text, left, right, top, height });
  }
  return lines;
}

const PLAIN_LETTERS: Record<string, string> = { "₹": "Rs", "€": "EUR", "–": "-", "—": "-", "−": "-", "‘": "'", "’": "'", "“": '"', "”": '"', "…": "...", "•": "-" };

/** The fonts that every PDF has know only western letters. Others can be read, but not copied. */
const toPlainLetters = (text: string) => text.replace(/[^\x20-\x7e\xa1-\xff]/g, (letter) => PLAIN_LETTERS[letter] ?? "");

/**
 * Adds the font to all of these documents, or to none. One that arrives late would change the
 * size of the text between measuring and drawing, and the end of a page would be missing.
 * Without it, such as offline, the document has a plain font. Returns what to remove afterwards.
 */
async function addFont(font: PdfLook["font"], pages: Document[], text: string): Promise<HTMLStyleElement[]> {
  const styles: HTMLStyleElement[] = [];
  const weights = FONTS[font];
  const signal = AbortSignal.timeout(FONT_WAIT_MS);

  async function load(): Promise<boolean> {
    const response = await fetch(`https://fonts.googleapis.com/css2?family=${font}:wght@${weights.join(";")}&display=swap`, { signal });
    if (!response.ok) return false;
    const css = await response.text();
    if (signal.aborted) return false;

    const letters = [...new Set(text)].join(""); // Only the parts of the font for these
    await Promise.all(
      pages.map((page) => {
        const style = page.createElement("style");
        style.textContent = css;
        page.head.appendChild(style);
        styles.push(style);
        return Promise.all(weights.map((weight) => page.fonts.load(`${weight} 12pt ${font}`, letters)));
      }),
    );
    return true;
  }

  const isTooLate = new Promise<boolean>((resolve) => signal.addEventListener("abort", () => resolve(false)));
  const isLoaded = await Promise.race([load().catch(() => false), isTooLate]);
  if (isLoaded) return styles;
  styles.forEach((style) => style.remove());
  return [];
}

/** The content with only some of its blocks, and without the lists and boxes that are empty then. */
function copyBlocks(content: HTMLElement, start: number, end: number): HTMLElement {
  const copy = content.cloneNode(true) as HTMLElement;
  for (const element of copy.querySelectorAll<HTMLElement>(".pdf-slice-item")) {
    const index = Number(element.dataset.index);
    if (index >= start && index < end) continue;
    let empty: HTMLElement | null = element;
    while (empty && empty !== copy) {
      const parent: HTMLElement | null = empty.parentElement;
      empty.remove();
      empty = parent && parent.children.length === 0 ? parent : null;
    }
  }
  return copy;
}
