import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

function csvCell(value: string) {
  if (/[",\r\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

export function buildCsv(headers: string[], rows: string[][]) {
  return `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}

function pdfSafe(value: string) {
  return value.replace(/[^\u0020-\u00FF]/g, "?").replaceAll("\t", " ");
}

export async function buildPdf(title: string, subtitle: string, headers: string[], rows: string[][]) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const width = 792;
  const height = 612;
  const margin = 36;
  let page = doc.addPage([width, height]);
  let y = height - margin;

  const text = (value: string, x: number, size: number, strong = false) => {
    page.drawText(pdfSafe(value).slice(0, 90), {
      x,
      y,
      size,
      font: strong ? bold : font,
      color: rgb(0.11, 0.16, 0.24),
    });
  };

  const startPage = (continued: boolean) => {
    y = height - margin;
    text(title, margin, 16, true);
    y -= 18;
    text(continued ? `${subtitle}  ·  continued` : subtitle, margin, 10);
    y -= 22;
  };

  startPage(false);
  const cols = Math.max(headers.length, 1);
  const colWidth = (width - margin * 2) / cols;

  const drawRow = (cells: string[], strong: boolean) => {
    if (y < margin + 16) {
      page = doc.addPage([width, height]);
      startPage(true);
    }
    cells.forEach((cell, index) => text(cell, margin + index * colWidth, strong ? 9 : 8, strong));
    y -= 16;
  };

  drawRow(headers, true);
  for (const row of rows.slice(0, 2000)) drawRow(row, false);
  return doc.save();
}
