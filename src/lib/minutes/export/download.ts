import type { jsPDF } from "jspdf";
import type { MinutesRecord } from "../record";
import { getContent, type VersionStamp } from "./content";

export type MinutesFormat = "docx" | "pdf";

/** Creates the document in the browser and saves it. The libraries are only loaded for this. */
export async function downloadMinutes(format: MinutesFormat, record: MinutesRecord, version: VersionStamp | null): Promise<void> {
  const content = getContent(record, version);
  if (format === "docx") {
    const { createWord } = await import("./word");
    return saveFile(await createWord(content), `${content.fileName}.docx`);
  }

  const [{ createPdf }, { buildPdfHtml }] = await Promise.all([import("@/lib/meeting-export/pdf"), import("./pdf-html")]);
  const pdf = await createPdf(buildPdfHtml(content), () => {});
  pdf.setProperties({ title: `Minutes of Meeting: ${record.title}`, creator: "MeetLog" });
  addPageNumbers(pdf);
  saveFile(pdf.output("blob"), `${content.fileName}.pdf`);
}

function addPageNumbers(pdf: jsPDF): void {
  const { width, height } = pdf.internal.pageSize;
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.setFont("helvetica", "normal").setFontSize(9).setTextColor("#64748b");
    pdf.text(`Page ${page} of ${pages}`, width - 16, height - 8, { align: "right", horizontalScale: 1 }); // Not the width of the hidden text before it
  }
}

const KEEP_ADDRESS_MS = 60_000;

function saveFile(file: Blob, name: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), KEEP_ADDRESS_MS); // Phones read the file a little later
}
