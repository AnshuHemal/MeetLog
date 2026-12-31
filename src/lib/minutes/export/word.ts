import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlign,
  WidthType,
  type IBorderOptions,
  type IRunOptions,
} from "docx";
import type { ContentSection, MinutesContent } from "./content";

/** Widths in twentieths of a point, as Word has them. A4 with margins of 2 cm. */
const PAGE = { width: 11906, height: 16838, margin: 1134 };
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
const NUMBER_WIDTH = 560;
/** Of the columns after the text. The text gets the rest. */
const DETAIL_WIDTH = 2100;
const FACT_WIDTH = 2000;

const COLOR = { ink: "0F172A", text: "1E293B", muted: "64748B", line: "CBD5E1", fill: "F1F5F9" };
/** The second one is for Hindi, Gujarati and other Indian scripts. */
const FONT = { ascii: "Calibri", hAnsi: "Calibri", eastAsia: "Calibri", cs: "Nirmala UI" };
const LIST = "points";

const LINE: IBorderOptions = { style: BorderStyle.SINGLE, size: 4, color: COLOR.line };
const NO_LINE: IBorderOptions = { style: BorderStyle.NONE, size: 0, color: "auto" };
const ROW_BORDERS = { top: NO_LINE, bottom: LINE, left: NO_LINE, right: NO_LINE };
const TABLE_BORDERS = { ...ROW_BORDERS, top: LINE, insideHorizontal: LINE, insideVertical: NO_LINE };

/** A real Word file, with headings, lists and tables that can be changed there. */
export function createWord({ title, status, facts, sections }: MinutesContent): Promise<Blob> {
  const heading = { font: FONT, bold: true, color: COLOR.ink };

  return Packer.toBlob(
    new Document({
      title: `Minutes of Meeting: ${title}`,
      creator: "MeetLog",
      styles: {
        default: {
          document: { run: { font: FONT, size: 22, color: COLOR.text }, paragraph: { spacing: { line: 276 } } },
          title: { run: { ...heading, size: 40 }, paragraph: { spacing: { before: 0, after: 60 }, keepNext: true } },
          heading1: { run: { ...heading, size: 26 }, paragraph: { spacing: { before: 320, after: 100 }, keepNext: true } },
        },
      },
      numbering: {
        config: [
          {
            reference: LIST,
            levels: [
              { level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { run: { font: FONT, size: 22 }, paragraph: { indent: { left: 425, hanging: 425 } } } },
            ],
          },
        ],
      },
      sections: [
        {
          properties: {
            page: {
              size: { width: PAGE.width, height: PAGE.height },
              margin: { top: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin, right: PAGE.margin },
            },
          },
          footers: { default: createFooter(title) },
          children: [
            new Paragraph({ children: [new TextRun({ text: "MINUTES OF MEETING", bold: true, size: 18, color: COLOR.muted, characterSpacing: 30 })], spacing: { after: 40 }, keepNext: true }),
            new Paragraph({ heading: HeadingLevel.TITLE, children: toRuns(title) }),
            new Paragraph({ children: toRuns(status, { color: COLOR.muted }), spacing: { after: 240 } }),
            createTable(
              [FACT_WIDTH, CONTENT_WIDTH - FACT_WIDTH],
              facts.map(({ name, value }) => [{ text: name, isHeader: true }, { text: value }]),
            ),
            ...sections.flatMap((section, index) => [new Paragraph({ heading: HeadingLevel.HEADING_1, children: toRuns(section.heading) }), ...createSection(section, index)]),
          ],
        },
      ],
    }),
  );
}

/** `instance` lets the numbers of every list begin at 1. */
function createSection({ columns, rows }: ContentSection, instance: number): (Paragraph | Table)[] {
  if (rows.length === 0) return [new Paragraph({ children: toRuns("None", { color: COLOR.muted }) })];
  if (columns.length === 0) {
    return rows.map(([text]) => new Paragraph({ children: toRuns(text), numbering: { reference: LIST, level: 0, instance }, spacing: { after: 80 } }));
  }

  const details = columns.length - 1;
  const widths = [NUMBER_WIDTH, CONTENT_WIDTH - NUMBER_WIDTH - details * DETAIL_WIDTH, ...Array<number>(details).fill(DETAIL_WIDTH)];
  const header = ["No.", ...columns].map((text) => ({ text, isHeader: true }));
  return [createTable(widths, [header, ...rows.map((row, index) => [`${index + 1}`, ...row].map((text) => ({ text })))])];
}

interface Cell {
  text: string;
  isHeader?: boolean;
}

/** Fixed widths, because one very long word would push the other columns off the page. */
const createTable = (columnWidths: number[], rows: Cell[][]) =>
  new Table({
    columnWidths,
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: TABLE_BORDERS,
    rows: rows.map(
      (cells) =>
        new TableRow({
          cantSplit: true,
          tableHeader: cells.every(({ isHeader }) => isHeader), // Again at the top of the next page
          children: cells.map((cell, index) => createCell(cell, columnWidths[index])),
        }),
    ),
  });

/** Google Docs also needs the width in every cell. */
const createCell = ({ text, isHeader }: Cell, width: number) =>
  new TableCell({
    width: { size: width, type: WidthType.DXA },
    borders: ROW_BORDERS,
    margins: { top: 70, bottom: 70, left: 100, right: 100 },
    verticalAlign: VerticalAlign.TOP,
    ...(isHeader && { shading: { type: ShadingType.CLEAR, color: "auto", fill: COLOR.fill } }),
    children: [new Paragraph({ children: toRuns(text, { bold: isHeader }) })],
  });

const createFooter = (title: string) =>
  new Footer({
    children: [
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_WIDTH }],
        children: [
          new TextRun({ text: title.length > 70 ? `${title.slice(0, 70)}…` : title, size: 18, color: COLOR.muted }),
          new TextRun({ children: ["\tPage ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], size: 18, color: COLOR.muted }),
        ],
      }),
    ],
  });

/** Word has no line breaks inside a text. */
const toRuns = (text: string, style: IRunOptions = {}) => text.split(/\r?\n/).map((line, index) => new TextRun({ ...style, text: line, break: index > 0 ? 1 : 0 }));
