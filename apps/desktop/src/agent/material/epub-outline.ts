import { execFile } from "node:child_process";
import { posix } from "node:path";
import { cleanMaterialTitle, type MaterialSection, type OutlineItem } from "../../shared/material.js";
import type { RunExecFile } from "../tools/run-script.js";
import type { MaterialOutline } from "./outline.js";
import { fileNameTitle } from "./file-title.js";
import { runCommand } from "./exec.js";
import { cleanMarkupText, parseAttributes } from "./xml.js";

function cleanTitle(value: string): string {
  return cleanMaterialTitle(value);
}

async function unzipEntry(
  exec: RunExecFile,
  epubPath: string,
  entry: string,
): Promise<string | null> {
  const result = await runCommand(exec, "unzip", ["-p", epubPath, entry]);
  if (result.code === "ENOENT") throw new Error("没装 unzip，拆不了 epub");
  if (!result.ok) return null;
  return result.stdout;
}

function resolveHref(baseFile: string, href: string): string {
  const raw = href.split("#")[0]?.split("?")[0] ?? "";
  if (raw === "") return "";
  if (raw.startsWith("/")) return posix.normalize(raw.slice(1));
  return posix.normalize(posix.join(posix.dirname(baseFile), raw));
}

function sectionsFromItems(items: OutlineItem[], baseFile: string): MaterialSection[] {
  const seen = new Set<string>();
  const sections: MaterialSection[] = [];
  for (const item of items) {
    if (item.level < 1 || item.level > 3) continue;
    const title = cleanTitle(item.title);
    const href = resolveHref(baseFile, item.href ?? "");
    if (title === "" || href === "") continue;
    const key = `${href}\u0000${title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const level: 1 | 2 | 3 = item.level === 1 ? 1 : item.level === 2 ? 2 : 3;
    sections.push({ id: `s${sections.length + 1}`, level, title, href });
  }
  return sections;
}

function navBodyOf(html: string): string {
  const navs = [...html.matchAll(/<nav\b([^>]*)>([\s\S]*?)<\/nav>/gi)];
  for (const match of navs) {
    const attrs = parseAttributes(match[1] ?? "");
    if ((attrs["epub:type"] ?? "").split(/\s+/).includes("toc")) return match[2] ?? "";
  }
  return navs[0]?.[2] ?? html;
}

export function parseEpubNav(html: string): OutlineItem[] {
  const body = navBodyOf(html);
  const tokens = /<ol\b[^>]*>|<\/ol>|<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  const items: OutlineItem[] = [];
  let depth = 0;
  for (const match of body.matchAll(tokens)) {
    const token = match[0];
    if (/^<ol\b/i.test(token)) {
      depth += 1;
      continue;
    }
    if (/^<\/ol/i.test(token)) {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth > 3) continue;
    const attrs = parseAttributes(match[1] ?? "");
    const href = attrs.href ?? "";
    if (href === "") continue;
    items.push({ level: Math.max(1, depth), title: cleanMarkupText(match[2] ?? ""), href });
  }
  return items;
}

export function parseEpubNcx(xml: string): OutlineItem[] {
  const tokens = /<navPoint\b[^>]*>|<\/navPoint>|<navLabel\b[^>]*>[\s\S]*?<\/navLabel>|<content\b[^>]*?\/?>/gi;
  const items: { level: number; title: string; href: string }[] = [];
  const stack: { level: number; title: string; href: string }[] = [];
  for (const match of xml.matchAll(tokens)) {
    const token = match[0];
    if (/^<navPoint\b/i.test(token)) {
      const item = { level: stack.length + 1, title: "", href: "" };
      stack.push(item);
      items.push(item);
      continue;
    }
    if (/^<\/navPoint/i.test(token)) {
      stack.pop();
      continue;
    }
    const current = stack[stack.length - 1];
    if (current === undefined) continue;
    if (/^<navLabel\b/i.test(token)) {
      const text = /<text\b[^>]*>([\s\S]*?)<\/text>/i.exec(token);
      current.title = cleanMarkupText(text?.[1] ?? token.replace(/<[^>]*>/g, ""));
      continue;
    }
    const attrs = parseAttributes(token);
    if (attrs.src !== undefined) current.href = attrs.src;
  }
  return items
    .filter((item) => item.level <= 3 && item.title !== "" && item.href !== "")
    .map((item) => ({ level: item.level, title: item.title, href: item.href }));
}

function opfPathFromContainer(xml: string): string | null {
  const match = /<rootfile\b([^>]*?)\/?>/i.exec(xml);
  if (match === null) return null;
  const path = parseAttributes(match[1] ?? "")["full-path"];
  return path === undefined || path === "" ? null : path;
}

function metadataOf(opf: string): { title: string; author: string } {
  const titleMatch = /<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opf);
  const authorMatch = /<dc:creator\b[^>]*>([\s\S]*?)<\/dc:creator>/i.exec(opf);
  return {
    title: cleanMarkupText(titleMatch?.[1] ?? ""),
    author: cleanMarkupText(authorMatch?.[1] ?? ""),
  };
}

function tocEntryOf(opf: string, opfPath: string): { path: string; kind: "nav" | "ncx" } | null {
  const manifest = /<manifest\b[^>]*>([\s\S]*?)<\/manifest>/i.exec(opf)?.[1] ?? opf;
  let ncx: string | null = null;
  for (const match of manifest.matchAll(/<item\b([^>]*?)\/?>/gi)) {
    const attrs = parseAttributes(match[1] ?? "");
    const href = attrs.href;
    if (href === undefined || href === "") continue;
    const properties = (attrs.properties ?? "").split(/\s+/);
    if (properties.includes("nav")) {
      return { path: resolveHref(opfPath, href), kind: "nav" };
    }
    const media = attrs["media-type"] ?? "";
    if (ncx === null && (media === "application/x-dtbncx+xml" || href.toLowerCase().endsWith(".ncx"))) {
      ncx = resolveHref(opfPath, href);
    }
  }
  return ncx === null ? null : { path: ncx, kind: "ncx" };
}

export async function extractEpubOutline(
  filePath: string,
  exec: RunExecFile = execFile,
): Promise<MaterialOutline> {
  const container = await unzipEntry(exec, filePath, "META-INF/container.xml");
  if (container === null) throw new Error("epub 读不出来：缺少 META-INF/container.xml");
  const opfPath = opfPathFromContainer(container);
  if (opfPath === null) throw new Error("epub 读不出来：container.xml 没有 rootfile");
  const opf = await unzipEntry(exec, filePath, opfPath);
  if (opf === null) throw new Error(`epub 读不出来：找不到 ${opfPath}`);
  const meta = metadataOf(opf);
  const title = meta.title === "" ? fileNameTitle(filePath) : cleanTitle(meta.title);
  const base = {
    format: "epub" as const,
    title,
    ...(meta.author === "" ? {} : { author: meta.author }),
  };
  const entry = tocEntryOf(opf, opfPath);
  if (entry === null) return { ...base, status: "needs-model", sections: [] };
  const tocText = await unzipEntry(exec, filePath, entry.path);
  if (tocText === null) return { ...base, status: "needs-model", sections: [] };
  const items = entry.kind === "nav" ? parseEpubNav(tocText) : parseEpubNcx(tocText);
  const sections = sectionsFromItems(items, entry.path);
  if (sections.length === 0) return { ...base, status: "needs-model", sections: [] };
  return { ...base, status: "ready", sections };
}

