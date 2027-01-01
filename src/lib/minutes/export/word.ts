import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  LevelFormat,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  WidthType,
  type IBorderOptions,
  type IRunOptions,
} from "docx";
import type { PointText } from "../sections";
import type { ContentBlock, ContentSection, MinutesContent } from "./content";

/** Widths in twentieths of a point, as Word has them. A4 with margins of one inch. */
const PAGE = { width: 11906, height: 16838, margin: 1440 };
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
const DETAIL_WIDTHS = [1708, CONTENT_WIDTH - 1708];
const ACTION_WIDTHS = [620, CONTENT_WIDTH - 620 - 1802 - 1918, 1802, 1918];

const BLACK = "000000";
const MUTED = "595959";
const HEADER_FILL = "F2F2F2";
/** The second one is for Hindi, Gujarati and other Indian scripts. */
const FONT = { ascii: "Calibri", hAnsi: "Calibri", eastAsia: "Calibri", cs: "Nirmala UI" };
const BOX_FONT = "Segoe UI Symbol";
const BULLETS = "bullets";
const NUMBERS = "numbers";
const AFTER_LIST_ITEM = 100;

const LINE: IBorderOptions = { style: BorderStyle.SINGLE, size: 4, color: BLACK };
const TABLE_BORDERS = { top: LINE, bottom: LINE, left: LINE, right: LINE, insideHorizontal: LINE, insideVertical: LINE };

/** A real Word document, with headings, lists and tables that can be changed there. Packer turns it into a file. */
export function createWord({ title, byline, summary, details, sections, stamp }: MinutesContent): Document {
  const heading = { font: FONT, bold: true, color: BLACK };
  const indent = (left: number) => ({ paragraph: { indent: { left, hanging: 360 } } });

  return new Document({
    title,
    creator: "MeetLog",
    styles: {
      default: {
        document: { run: { font: FONT, size: 22, color: BLACK }, paragraph: { spacing: { line: 259, after: 160 } } },
        heading1: { run: { ...heading, size: 32 }, paragraph: { spacing: { before: 0, after: 120 }, keepNext: true } },
        heading2: { run: { ...heading, size: 26 }, paragraph: { spacing: { before: 280, after: 100 }, keepNext: true } },
      },
    },
    numbering: {
      config: [
        {
          reference: BULLETS,
          levels: [
            { level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: indent(720) },
            { level: 1, format: LevelFormat.BULLET, text: "o", alignment: AlignmentType.LEFT, style: indent(1440) },
          ],
        },
        { reference: NUMBERS, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: indent(720) }] },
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
        footers: { default: createFooter(stamp) },
        children: [
          new Paragraph({ heading: HeadingLevel.HEADING_1, children: toRuns(title) }),
          ...(byline ? [new Paragraph({ children: toRuns(byline) })] : []),
          ...summary.map((text) => new Paragraph({ children: toRuns(text) })),
          createHeading(details.heading),
          createTable(DETAIL_WIDTHS, [details.columns, ...details.rows], true),
          ...(details.project ? [new Paragraph({ children: toRuns(`Project: ${details.project}`), spacing: { before: 120 } })] : []),
          ...sections.flatMap(createSection),
        ],
      },
    ],
  });
}

const createHeading = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: toRuns(text) });

const createSection = ({ heading, blocks }: ContentSection, section: number) => [
  createHeading(heading),
  ...blocks.flatMap((block, index) => createBlock(block, section * 100 + index)),
];

/** `instance` lets the numbers of every list begin at 1. */
function createBlock(block: ContentBlock, instance: number): (Paragraph | Table)[] {
  switch (block.type) {
    case "subheading":
      return [new Paragraph({ children: toRuns(block.text, { bold: true }), spacing: { before: 120, after: 80 }, keepNext: true })];
    case "actions":
      return [createTable(ACTION_WIDTHS, [block.columns, ...block.rows])];
    case "checklist":
      return block.points.map(({ text, isDone }) =>
        createListItem(BULLETS, 0, [new TextRun({ text: isDone ? "☒" : "☐", font: BOX_FONT }), new TextRun(" "), ...toRuns(text)]),
      );
    case "list":
      return block.points.flatMap((point) => [
        createListItem(block.isNumbered ? NUMBERS : BULLETS, 0, toPointRuns(point), instance),
        ...point.details.map((detail) => createListItem(BULLETS, 1, toRuns(detail))),
      ]);
  }
}

const createListItem = (reference: string, level: number, children: TextRun[], instance = 0) =>
  new Paragraph({ children, numbering: { reference, level, instance }, spacing: { after: AFTER_LIST_ITEM } });

const toPointRuns = ({ lead, rest }: PointText) => [
  ...(lead ? toRuns(lead, { bold: true }) : []),
  ...(lead && rest ? [new TextRun(" ")] : []),
  ...(rest ? toRuns(rest) : []),
];

/** Fixed widths, because one very long word would push the other columns off the page. The first row is the header. */
const createTable = (columnWidths: number[], rows: string[][], hasNames = false) =>
  new Table({
    columnWidths,
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: TABLE_BORDERS,
    rows: rows.map(
      (texts, row) =>
        new TableRow({
          cantSplit: true,
          tableHeader: row === 0, // Again at the top of the next page
          children: texts.map(
            (text, column) =>
              new TableCell({
                width: { size: columnWidths[column], type: WidthType.DXA }, // Google Docs also needs it here
                margins: { top: 50, bottom: 50, left: 108, right: 108 },
                ...(row === 0 && { shading: { type: ShadingType.CLEAR, color: "auto", fill: HEADER_FILL } }),
                children: [new Paragraph({ children: toRuns(text, { bold: hasNames && row > 0 && column === 0 }), spacing: { after: 0 } })],
              }),
          ),
        }),
    ),
  });

const createFooter = (stamp: string) =>
  new Footer({
    children: [
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_WIDTH }],
        spacing: { after: 0 },
        children: [
          new TextRun({ text: stamp, size: 18, color: MUTED }),
          new TextRun({ children: ["\tPage ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], size: 18, color: MUTED }),
        ],
      }),
    ],
  });

/** Word has no line breaks inside a text. */
const toRuns = (text: string, style: IRunOptions = {}) => text.split(/\r?\n/).map((line, index) => new TextRun({ ...style, text: line, break: index > 0 ? 1 : 0 }));
