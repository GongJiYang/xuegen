// 侧栏「功能」组的来源：docs/wiki/ 下每个 `*.md` 页。
// 新页只要在页首（`# ` 标题之前）写 frontmatter `order: <数>`，
// 侧栏就按 order 升序排，文字取页里第一个 `# ` 标题，不用再改 config.mts。
// 注意：dev 服务器下新加页要重启才进侧栏（模块加载时只读一次目录）。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function readPageMeta(source) {
  const normalized = source.replace(/\r\n/g, "\n");
  let body = normalized;
  let order = null;

  if (normalized.startsWith("---\n")) {
    const end = normalized.indexOf("\n---", 4);
    if (end !== -1) {
      const frontmatter = normalized.slice(4, end);
      const match = frontmatter.match(/^order:\s*(-?\d+)\s*$/m);
      if (match) {
        order = Number.parseInt(match[1], 10);
      }
      body = normalized.slice(end + 4);
    }
  }

  let title = null;
  const heading = body.match(/^# (.+)$/m);
  if (heading) {
    title = heading[1].trim();
  }

  return { order, title };
}

export function featureItems(pages) {
  const ordered = pages.filter((page) => page.order !== null);
  const seen = new Map();
  for (const page of ordered) {
    if (page.title === null) {
      throw new Error(`页面 ${page.file} 写了 order，但没有 \`# \` 标题。`);
    }
    if (seen.has(page.order)) {
      throw new Error(
        `页面 ${seen.get(page.order)} 和 ${page.file} 的 order 都是 ${page.order}，请改成不同的数。`,
      );
    }
    seen.set(page.order, page.file);
  }
  return ordered
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((page) => ({
      text: page.title,
      link: "/" + page.file.replace(/\.md$/, ""),
    }));
}

export function loadFeatureItems(dir) {
  const pages = readdirSync(dir)
    .filter((file) => file.endsWith(".md"))
    .map((file) => {
      const { order, title } = readPageMeta(readFileSync(join(dir, file), "utf8"));
      return { file, order, title };
    });
  return featureItems(pages);
}
