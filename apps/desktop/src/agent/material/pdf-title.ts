import { cleanMarkupText, parseAttributes } from "./xml.js";

interface TextBlock {
  text: string;
  top: number;
  left: number;
  width: number;
  height: number;
  size: number;
}

interface ParsedPage {
  height: number;
  blocks: TextBlock[];
}

function parseNumber(value: string | undefined): number {
  if (value === undefined) return Number.NaN;
  return Number.parseFloat(value);
}

function parseFonts(content: string): Map<string, number> {
  const fonts = new Map<string, number>();
  for (const match of content.matchAll(/<fontspec\b([^>]*)\/?>/gi)) {
    const attrs = parseAttributes(match[1] ?? "");
    const id = attrs.id;
    const size = parseNumber(attrs.size);
    if (id !== undefined && Number.isFinite(size) && size > 0) fonts.set(id, size);
  }
  return fonts;
}

function parsePages(xml: string): ParsedPage[] {
  const pages: ParsedPage[] = [];
  const pageRe = /<page\b([^>]*)>([\s\S]*?)(?=<page\b|<\/pdf2xml>|$)/gi;
  for (const match of xml.matchAll(pageRe)) {
    const attrs = parseAttributes(match[1] ?? "");
    const height = parseNumber(attrs.height);
    const content = match[2] ?? "";
    const fonts = parseFonts(content);
    const blocks: TextBlock[] = [];
    for (const textMatch of content.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi)) {
      const textAttrs = parseAttributes(textMatch[1] ?? "");
      const text = cleanMarkupText(textMatch[2] ?? "");
      if (text === "") continue;
      const font = textAttrs.font ?? "";
      const fallbackSize = parseNumber(textAttrs.height);
      const size = fonts.get(font) ?? fallbackSize;
      const top = parseNumber(textAttrs.top);
      const left = parseNumber(textAttrs.left);
      const width = parseNumber(textAttrs.width);
      const blockHeight = parseNumber(textAttrs.height);
      if (!Number.isFinite(size) || size <= 0) continue;
      blocks.push({
        text,
        top: Number.isFinite(top) ? top : 0,
        left: Number.isFinite(left) ? left : 0,
        width: Number.isFinite(width) ? width : 0,
        height: Number.isFinite(blockHeight) ? blockHeight : 0,
        size,
      });
    }
    pages.push({ height: Number.isFinite(height) && height > 0 ? height : 0, blocks });
  }
  return pages;
}

function isSidebarText(block: TextBlock): boolean {
  if (/^arxiv:/i.test(block.text)) return true;
  return block.height > 10 && block.height >= Math.max(block.width, 1) * 2;
}

function joinSegments(segments: readonly TextBlock[]): string {
  let line = "";
  for (const segment of [...segments].sort((a, b) => a.left - b.left)) {
    const text = segment.text.trim();
    if (text === "") continue;
    if (line === "" || line.endsWith("-")) line += text;
    else line += ` ${text}`;
  }
  return line;
}

function toLines(blocks: readonly TextBlock[]): string[] {
  const sorted = [...blocks].sort((a, b) => a.top - b.top || a.left - b.left);
  const lines: { top: number; height: number; blocks: TextBlock[] }[] = [];
  for (const block of sorted) {
    const last = lines[lines.length - 1];
    const tolerance = last === undefined ? 0 : Math.max(2, Math.min(last.height, block.height) * 0.35);
    if (last !== undefined && Math.abs(block.top - last.top) <= tolerance) {
      last.blocks.push(block);
      last.height = Math.max(last.height, block.height);
    } else {
      lines.push({ top: block.top, height: block.height, blocks: [block] });
    }
  }
  const result: string[] = [];
  for (const line of lines) {
    const joined = joinSegments(line.blocks);
    if (joined === "") continue;
    const previous = result[result.length - 1];
    if (previous === undefined) result.push(joined);
    else if (previous.endsWith("-")) result[result.length - 1] = `${previous}${joined}`;
    else result[result.length - 1] = `${previous} ${joined}`;
  }
  return result;
}

function joinLines(blocks: readonly TextBlock[]): string {
  return toLines(blocks).join(" ").replace(/\s+/g, " ").trim();
}

function isNonTitleHeading(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (/^(abstract|摘要|contents|目录|table of contents)(?=$|[\s:：.。])/i.test(lower)) return true;
  if (/^(proceedings|conference|journal|workshop|symposium|transactions)\b/i.test(lower)) return true;
  return /\b(proceedings of|conference on|international conference|workshop on|symposium on)\b/i.test(lower);
}

function validTitle(raw: string): string | null {
  const text = raw.replace(/\s+/g, " ").trim();
  const chars = Array.from(text);
  if (chars.length < 4 || chars.length > 200) return null;
  if (isNonTitleHeading(text)) return null;
  if (/^[\d\s.,;:!?()[\]{}_\-/\\|]+$/u.test(text)) return null;
  const compact = Array.from(text.replace(/\s+/g, ""));
  const letters = compact.filter((char) => /\p{L}/u.test(char)).length;
  if (letters * 2 < compact.length) return null;
  return text;
}

function titleFromBlocks(blocks: readonly TextBlock[]): string | null {
  const sizes = [...new Set(blocks.map((block) => block.size))].sort((a, b) => b - a);
  const tiers: number[][] = [];
  for (const size of sizes) {
    const last = tiers[tiers.length - 1];
    const head = last?.[0];
    if (last !== undefined && head !== undefined && head - size <= 1) last.push(size);
    else tiers.push([size]);
  }
  for (const tier of tiers.slice(0, 3)) {
    const allowed = new Set(tier);
    const tierBlocks = blocks.filter((block) => allowed.has(block.size));
    const candidate = validTitle(joinLines(tierBlocks));
    if (candidate !== null) return candidate;
  }
  return null;
}

export function pdfTitleFromXml(xml: string): string | null {
  for (const page of parsePages(xml).slice(0, 2)) {
    const blocks = page.blocks.filter((block) => {
      if (isSidebarText(block)) return false;
      return page.height === 0 || block.top < page.height * 0.6;
    });
    if (blocks.length === 0) continue;
    return titleFromBlocks(blocks);
  }
  return null;
}
