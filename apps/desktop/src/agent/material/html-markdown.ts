const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  copy: "©",
  reg: "®",
  times: "×",
  divide: "÷",
  laquo: "«",
  raquo: "»",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
};

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _match;
    })
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _match;
    })
    .replace(/&([a-zA-Z][a-zA-Z0-9]+);/g, (match, name: string) => NAMED_ENTITIES[name] ?? match);
}

function stripTags(text: string): string {
  return text.replace(/<[^>]*>/g, " ");
}

function cleanText(text: string): string {
  return decodeHtmlEntities(stripTags(text)).replace(/\s+/g, " ").trim();
}

export function extractHtmlTitle(html: string): string {
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  if (title !== undefined) {
    const cleaned = cleanText(title);
    if (cleaned !== "") return cleaned;
  }
  const heading = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  return heading === undefined ? "" : cleanText(heading);
}

function resolveHref(href: string, baseUrl: string | undefined): string {
  const trimmed = decodeHtmlEntities(href).trim();
  if (trimmed === "" || baseUrl === undefined) return trimmed;
  try {
    return new URL(trimmed, baseUrl).toString();
  } catch {
    return trimmed;
  }
}

function attributeOf(attrs: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = re.exec(attrs);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
}

function selectContent(html: string): string {
  const article = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html);
  if (article !== null) return article[1] ?? "";
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html);
  if (main !== null) return main[1] ?? "";
  const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html);
  return body === null ? html : (body[1] ?? "");
}

function dropElements(html: string): string {
  let current = html;
  for (const tag of ["script", "style", "nav", "header", "footer", "aside", "form", "iframe", "noscript"]) {
    const paired = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, "gi");
    for (;;) {
      const next = current.replace(paired, " ");
      if (next === current) break;
      current = next;
    }
    current = current.replace(new RegExp(`<${tag}\\b[^>]*\\/>`, "gi"), " ");
  }
  return current;
}

function cleanLines(text: string): string {
  const lines = text.split("\n").map((line) => {
    let value = line.replace(/[ \t]+/g, " ").trim();
    if (value.startsWith("|") || value.endsWith("|")) {
      value = value.replace(/^\|\s*/, "").replace(/\s*\|$/, "").trim();
    }
    return value;
  });
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function tableToMarkdown(tableHtml: string): string {
  const rows: string[] = [];
  for (const row of tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)) {
    const cells: string[] = [];
    for (const cell of (row[1] ?? "").matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)) {
      const text = cleanText(cell[1] ?? "");
      if (text !== "") cells.push(text);
    }
    if (cells.length === 0) continue;
    rows.push(cells.length === 1 ? (cells[0] ?? "") : cells.join(" | "));
  }
  return rows.length === 0 ? "\n\n" : `\n\n${rows.join("\n")}\n\n`;
}

function dropRepeatedTitle(markdown: string, title: string): string {
  const needle = title.replace(/\s+/g, " ").trim();
  if (needle === "") return markdown;
  const lines = markdown.split("\n");
  const index = lines.findIndex((line) => line.trim() !== "");
  if (index === -1) return markdown;
  const first = (lines[index] ?? "").trim().replace(/^#{1,6}\s+/, "").trim();
  if (first !== needle) return markdown;
  lines.splice(index, 1);
  return lines.join("\n").replace(/^\n+/, "");
}

export function htmlToMarkdown(html: string, baseUrl?: string): { title: string; markdown: string } {
  const title = extractHtmlTitle(html);
  let content = html.replace(/<!--[\s\S]*?-->/g, " ");
  const math: string[] = [];
  content = content.replace(/<math\b([^>]*)>([\s\S]*?)<\/math>/gi, (_match, attrs: string, body: string) => {
    const annotation = /<annotation\b([^>]*)>([\s\S]*?)<\/annotation>/gi;
    let tex = "";
    for (const match of body.matchAll(annotation)) {
      const annotationAttrs = match[1] ?? "";
      if (/encoding\s*=\s*["']application\/x-tex["']/i.test(annotationAttrs)) {
        tex = decodeHtmlEntities(stripTags(match[2] ?? "")).trim();
        break;
      }
    }
    if (tex === "") return " ";
    const display = /display\s*=\s*["']block["']/i.test(attrs);
    const token = `\uE000MATH${math.length}\uE001`;
    math.push(display ? `\n\n$$${tex}$$\n\n` : `$${tex}$`);
    return token;
  });
  content = selectContent(content);
  content = dropElements(content);
  const blocks: string[] = [];
  content = content.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_match, body: string) => {
    const code = decodeHtmlEntities(
      (body ?? "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]*>/g, ""),
    )
      .replace(/\n+$/, "")
      .replace(/^\n+/, "");
    const token = `\uE000BLOCK${blocks.length}\uE001`;
    blocks.push(`\n\n\`\`\`\n${code}\n\`\`\`\n\n`);
    return token;
  });
  const inlineCode: string[] = [];
  content = content.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_match, body: string) => {
    const token = `\uE000CODE${inlineCode.length}\uE001`;
    inlineCode.push(`\`${decodeHtmlEntities(stripTags(body ?? "")).trim()}\``);
    return token;
  });
  content = content.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_match, attrs: string, body: string) => {
    const href = resolveHref(attributeOf(attrs ?? "", "href"), baseUrl);
    const label = cleanText(body ?? "");
    if (label === "") return "";
    if (href === "" || /^javascript:/i.test(href)) return label;
    return `[${label}](${href})`;
  });
  content = content.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_match, level: string, body: string) => {
    const hashes = "#".repeat(Number(level));
    return `\n\n${hashes} ${cleanText(body ?? "")}\n\n`;
  });
  content = content.replace(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi, (_match, body: string) =>
    tableToMarkdown(body ?? ""),
  );
  content = content
    .replace(/<tr\b[^>]*>/gi, "\n")
    .replace(/<\/tr\s*>/gi, "\n")
    .replace(/<t[dh]\b[^>]*>/gi, " | ")
    .replace(/<\/t[dh]\s*>/gi, "")
    .replace(/<\/?(table|thead|tbody|tfoot)\b[^>]*>/gi, "\n");
  content = content
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/li\s*>/gi, "\n")
    .replace(/<\/?(ul|ol)\b[^>]*>/gi, "\n");
  content = content
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<blockquote\b[^>]*>/gi, "\n\n> ")
    .replace(/<\/blockquote\s*>/gi, "\n\n")
    .replace(/<p\b[^>]*>/gi, "\n\n")
    .replace(/<\/p\s*>/gi, "\n\n")
    .replace(/<\/?(div|section|article|main)\b[^>]*>/gi, "\n\n");
  content = content.replace(/<[^>]*>/g, " ");
  content = decodeHtmlEntities(content);
  content = content.replace(/\uE000MATH(\d+)\uE001/g, (_match, index: string) => math[Number(index)] ?? "");
  content = content.replace(/\uE000BLOCK(\d+)\uE001/g, (_match, index: string) => blocks[Number(index)] ?? "");
  content = content.replace(/\uE000CODE(\d+)\uE001/g, (_match, index: string) => inlineCode[Number(index)] ?? "");
  const markdown = dropRepeatedTitle(cleanLines(content), title);
  return { title, markdown };
}
