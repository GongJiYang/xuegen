import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fetchUrl, type FetchLike } from "./fetch-url.js";
import { htmlToMarkdown } from "./html-markdown.js";
import type { UrlLookup } from "./url-check.js";

export interface UrlMaterialOptions {
  fetch?: FetchLike;
  lookup?: UrlLookup;
  now?: string;
  tempRoot?: string;
}

export type PreparedUrlMaterial =
  | { kind: "pdf"; path: string; url: string; cleanup(): Promise<void> }
  | { kind: "web"; file: string; url: string; title: string };

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function articleSlug(title: string, url: string, hash: string): string {
  const fromTitle = slugify(title);
  if (fromTitle !== "") return fromTitle;
  try {
    const host = new URL(url).hostname.replace(/^www\./i, "");
    const fromHost = slugify(host);
    if (fromHost !== "") return fromHost;
  } catch {
    void 0;
  }
  return `material-${hash.slice(0, 8)}`;
}

function nextArticlePath(vault: string, slug: string): { target: string; rel: string } {
  for (let index = 1; ; index += 1) {
    const name = `${slug}${index === 1 ? "" : `-${index}`}.md`;
    const rel = `raw/articles/${name}`;
    const target = join(vault, rel);
    if (!existsSync(target)) return { target, rel };
  }
}

async function writeAtomic(target: string, content: string): Promise<void> {
  const dir = dirname(target);
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `.${basename(target)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    await writeFile(tmp, content, "utf8");
    await rename(tmp, target);
  } catch (error) {
    try {
      await unlink(tmp);
    } catch {
      void 0;
    }
    throw error;
  }
}

function isPdf(contentType: string, bytes: Buffer): boolean {
  if (contentType.includes("application/pdf")) return true;
  return bytes.subarray(0, 5).toString("latin1") === "%PDF-";
}

function pdfName(url: string): string {
  try {
    const parsed = new URL(url);
    const base = basename(parsed.pathname).replace(/\.pdf$/i, "");
    const slug = slugify(base);
    if (slug !== "") return `${slug}.pdf`;
  } catch {
    void 0;
  }
  return "material.pdf";
}

export async function prepareUrlMaterial(
  vault: string,
  rawUrl: string,
  options: UrlMaterialOptions = {},
): Promise<PreparedUrlMaterial> {
  const original = rawUrl.trim();
  const fetched = await fetchUrl(original, {
    ...(options.fetch !== undefined ? { fetch: options.fetch } : {}),
    ...(options.lookup !== undefined ? { lookup: options.lookup } : {}),
  });
  if (isPdf(fetched.contentType, fetched.bytes)) {
    const dir = await mkdtemp(join(options.tempRoot ?? tmpdir(), "xuegen-url-"));
    const path = join(dir, pdfName(original));
    await writeFile(path, fetched.bytes);
    return {
      kind: "pdf",
      path,
      url: original,
      cleanup: () => rm(dir, { recursive: true, force: true }),
    };
  }
  const html = fetched.bytes.toString("utf8");
  const converted = htmlToMarkdown(html, fetched.finalUrl);
  if (converted.markdown.replace(/\s+/g, "").length < 200) {
    throw new Error("这个网页读不出正文，可能要登录");
  }
  const hostname = new URL(fetched.finalUrl).hostname;
  const title = converted.title.trim() === "" ? hostname : converted.title.trim();
  const date = (options.now ?? new Date().toISOString()).slice(0, 10);
  const hash = createHash("sha256").update(`${original}\n${converted.markdown}`).digest("hex");
  const slug = articleSlug(title, original, hash);
  const target = nextArticlePath(vault, slug);
  const content = `# ${title}\n\n原网址：${original}\n抓取日期：${date}\n\n${converted.markdown.trim()}\n`;
  await writeAtomic(target.target, content);
  return { kind: "web", file: target.rel, url: original, title };
}
