export interface PdfOutlineNode {
  title: string;
  page: number;
  children?: PdfOutlineNode[];
}

export interface PdfFixtureOptions {
  pages: string[];
  outline?: PdfOutlineNode[];
  title?: string;
  author?: string;
}

function escapePdfText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function descendantCount(nodes: PdfOutlineNode[]): number {
  return nodes.reduce((sum, node) => sum + 1 + descendantCount(node.children ?? []), 0);
}

export function buildPdf(options: PdfFixtureOptions): Buffer {
  const objects: string[] = [];
  const reserve = (): number => {
    objects.push("");
    return objects.length;
  };
  const set = (id: number, body: string): void => {
    objects[id - 1] = body;
  };
  const catalogId = reserve();
  const pagesId = reserve();
  const fontId = reserve();
  const pageIds = options.pages.map(() => reserve());
  const contentIds = options.pages.map(() => reserve());
  const infoId = options.title !== undefined || options.author !== undefined ? reserve() : null;
  const outlineRootId = options.outline !== undefined && options.outline.length > 0 ? reserve() : null;

  const outlineIds = new Map<PdfOutlineNode, number>();
  const reserveOutline = (nodes: PdfOutlineNode[]): void => {
    for (const node of nodes) {
      outlineIds.set(node, reserve());
      reserveOutline(node.children ?? []);
    }
  };
  if (outlineRootId !== null) reserveOutline(options.outline ?? []);

  set(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R${outlineRootId === null ? "" : ` /Outlines ${outlineRootId} 0 R /PageMode /UseOutlines`} >>`);
  const kids = pageIds.map((id) => `${id} 0 R`).join(" ");
  set(pagesId, `<< /Type /Pages /Kids [${kids}] /Count ${pageIds.length} >>`);
  set(fontId, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  options.pages.forEach((text, index) => {
    const pageId = pageIds[index] ?? 0;
    const contentId = contentIds[index] ?? 0;
    const content = text === "" ? "" : `BT /F1 12 Tf 72 720 Td (${escapePdfText(text)}) Tj ET`;
    set(
      pageId,
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    set(contentId, `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`);
  });
  if (infoId !== null) {
    const title = options.title === undefined ? "" : ` /Title (${escapePdfText(options.title)})`;
    const author = options.author === undefined ? "" : ` /Author (${escapePdfText(options.author)})`;
    set(infoId, `<<${title}${author} >>`);
  }
  const fillOutline = (nodes: PdfOutlineNode[], parentId: number): { first: number; last: number } => {
    nodes.forEach((node, index) => {
      const id = outlineIds.get(node) ?? 0;
      const prev = index > 0 ? (outlineIds.get(nodes[index - 1] as PdfOutlineNode) ?? 0) : null;
      const next = index < nodes.length - 1 ? (outlineIds.get(nodes[index + 1] as PdfOutlineNode) ?? 0) : null;
      const children = node.children ?? [];
      const firstChild = children.length > 0 ? (outlineIds.get(children[0] as PdfOutlineNode) ?? 0) : null;
      const lastChild = children.length > 0 ? (outlineIds.get(children[children.length - 1] as PdfOutlineNode) ?? 0) : null;
      const parts = [
        `/Title (${escapePdfText(node.title)})`,
        `/Parent ${parentId} 0 R`,
        prev === null ? "" : `/Prev ${prev} 0 R`,
        next === null ? "" : `/Next ${next} 0 R`,
        firstChild === null ? "" : `/First ${firstChild} 0 R /Last ${lastChild} 0 R /Count ${descendantCount(children)}`,
        `/Dest [${pageIds[Math.max(0, Math.min(pageIds.length - 1, node.page - 1))]} 0 R /Fit]`,
      ].filter((part) => part !== "");
      set(id, `<< ${parts.join(" ")} >>`);
      if (children.length > 0) fillOutline(children, id);
    });
    return {
      first: outlineIds.get(nodes[0] as PdfOutlineNode) ?? 0,
      last: outlineIds.get(nodes[nodes.length - 1] as PdfOutlineNode) ?? 0,
    };
  };
  if (outlineRootId !== null) {
    const bounds = fillOutline(options.outline ?? [], outlineRootId);
    set(
      outlineRootId,
      `<< /Type /Outlines /First ${bounds.first} 0 R /Last ${bounds.last} 0 R /Count ${descendantCount(options.outline ?? [])} >>`,
    );
  }

  const chunks: string[] = ["%PDF-1.4\n"];
  const offsets: number[] = [0];
  let length = Buffer.byteLength(chunks[0] ?? "", "latin1");
  objects.forEach((body, index) => {
    offsets.push(length);
    const chunk = `${index + 1} 0 obj\n${body}\nendobj\n`;
    chunks.push(chunk);
    length += Buffer.byteLength(chunk, "latin1");
  });
  const xrefOffset = length;
  const xref = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objects.length + 1} /Root ${catalogId} 0 R${infoId === null ? "" : ` /Info ${infoId} 0 R`} >>`,
    "startxref",
    String(xrefOffset),
    "%%EOF",
    "",
  ].join("\n");
  chunks.push(xref);
  return Buffer.from(chunks.join(""), "latin1");
}
