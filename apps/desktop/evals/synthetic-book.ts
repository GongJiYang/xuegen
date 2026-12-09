/**
 * A tiny synthetic PDF for the add-book scenario: a title page with a table of
 * contents (chapters and page ranges) plus one chapter page. The reading skill
 * reads it with `pdftotext`, so the eval does not need a real book on disk.
 *
 * Written only into the throwaway temp vault; never into the repo fixture.
 */

/** A minimal single-font PDF whose pages are plain text lines. */
export function syntheticPdf(pages: string[][]): Buffer {
  const objects: Array<string | undefined> = [];
  const pageCount = pages.length;
  const fontId = 3 + pageCount * 2;
  const kids = pages.map((_, index) => `${3 + index * 2} 0 R`).join(" ");
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>`;
  pages.forEach((lines, index) => {
    const pageId = 3 + index * 2;
    const contentId = pageId + 1;
    const escaped = lines.map((line) => line.replace(/[()\\]/g, (match) => `\\${match}`));
    const stream = `BT /F1 12 Tf 72 730 Td 18 TL ${escaped.map((line) => `(${line}) Tj T*`).join(" ")} ET`;
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
      `/Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`;
  });
  objects[fontId] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id += 1) {
    const body = objects[id];
    if (body === undefined) continue;
    offsets[id] = Buffer.byteLength(out);
    out += `${id} 0 obj\n${body}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    if (objects[id] === undefined) {
      out += "0000000000 65535 f \n";
      continue;
    }
    out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** The contents of the synthetic 「Concrete Mathematics」 (chapter page ranges). */
export function concreteMathematicsPages(): string[][] {
  return [
    [
      "Concrete Mathematics - Table of Contents",
      "",
      "Chapter 1 Recurrent Problems pp.1-20",
      "Chapter 2 Sums pp.21-40",
      "Chapter 3 Integer Functions pp.41-58",
      "Chapter 4 Number Theory pp.59-78",
    ],
    [
      "Chapter 1 Recurrent Problems",
      "1.1 The Tower of Hanoi",
      "1.2 Lines in the Plane",
      "1.3 The Josephus Problem",
    ],
  ];
}
