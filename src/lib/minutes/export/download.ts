import type { jsPDF } from "jspdf";
import type { MinutesRecord } from "../record";
import type { MinutesVersionInfo } from "../types";
import { getContent } from "./content";

export type MinutesFormat = "docx" | "pdf";

export async function downloadMinutes(format: MinutesFormat, record: MinutesRecord, version: MinutesVersionInfo | null): Promise<void> {
  const file = await createMinutesFile(format, record, version);
  saveFile(file, file.name);
}

/** Creates the document in the browser. The libraries are only loaded for this. */
export async function createMinutesFile(format: MinutesFormat, record: MinutesRecord, version: MinutesVersionInfo | null): Promise<File> {
  const content = getContent(record, version);
  if (format === "docx") {
    const [{ createWord }, { Packer }] = await Promise.all([import("./word"), import("docx")]);
    return new File([await Packer.toBlob(createWord(content))], `${content.fileName}.docx`);
  }

  const [{ createPdf }, { buildPdfHtml, PDF_LOOK }] = await Promise.all([import("@/lib/meeting-export/pdf"), import("./pdf-html")]);
  const pdf = await createPdf(buildPdfHtml(content), () => {}, PDF_LOOK);
  pdf.setProperties({ title: content.title, creator: "MeetLog" });
  addFooter(pdf, content.stamp, PDF_LOOK.margin);
  return new File([pdf.output("blob")], `${content.fileName}.pdf`, { type: "application/pdf" });
}

function addFooter(pdf: jsPDF, stamp: string, margin: number): void {
  const { width, height } = pdf.internal.pageSize;
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.setFont("helvetica", "normal").setFontSize(9).setTextColor("#595959");
    const style = { renderingMode: "fill", horizontalScale: 1 } as const; // Not those of the hidden text before it
    pdf.text(stamp, margin, height - FOOTER_BOTTOM, style);
    pdf.text(`Page ${page} of ${pages}`, width - margin, height - FOOTER_BOTTOM, { ...style, align: "right" });
  }
}

/** Millimeters. */
const FOOTER_BOTTOM = 12.7;

const KEEP_ADDRESS_MS = 60_000;

function saveFile(file: Blob, name: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), KEEP_ADDRESS_MS); // Phones read the file a little later
}
