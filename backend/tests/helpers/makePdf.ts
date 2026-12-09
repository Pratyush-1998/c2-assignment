// Builds a minimal, valid text PDF in memory. Used by the tests and to create the sample PDF.
// Supports plain ASCII text only (enough for demo documents).

const LINES_PER_PAGE = 48;
const MAX_LINE_LENGTH = 90;

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

// Breaks long lines at spaces so they fit on the page.
function wrap(line: string): string[] {
  if (line.length <= MAX_LINE_LENGTH) return [line];

  const wrapped: string[] = [];
  let current = "";
  for (const word of line.split(" ")) {
    if ((current + " " + word).trim().length > MAX_LINE_LENGTH) {
      wrapped.push(current);
      current = word;
    } else {
      current = (current + " " + word).trim();
    }
  }
  wrapped.push(current);
  return wrapped;
}

export function makePdf(textLines: string[]): Buffer {
  const lines = textLines.flatMap(wrap);
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += LINES_PER_PAGE) {
    pages.push(lines.slice(i, i + LINES_PER_PAGE));
  }
  if (pages.length === 0) pages.push([]);

  // Object numbers: 1 = catalog, 2 = page tree, 3 = font, then (page, content) pairs.
  const pageObjectNumbers = pages.map((_, i) => 4 + i * 2);
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageObjectNumbers.map((n) => `${n} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];

  pages.forEach((pageLines, i) => {
    const content = `BT /F1 11 Tf 14 TL 50 780 Td ${pageLines
      .map((line) => `(${escapePdfText(line)}) Tj T*`)
      .join(" ")} ET`;

    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    );
  });

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((offset) => {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, "latin1");
}
