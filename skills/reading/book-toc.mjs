// 书页「## 目录」的解析：只读，无第三方依赖。
// 章行 `- Ch3 标题 · pp.108–159`；节行前置两个空格，同格式。单页写 `p.12`，
// 「–」或「-」都认；认不出的行跳过，不报错。
const HEADING = "## 目录";
const CHAPTER_SECTION_RE = /^##\s/;
const ENTRY_RE = /^(\S+)\s+(.*?)\s*·\s*(.+)$/;
const PAGES_RE = /^pp?\.\s*(\d+)(?:\s*[–-]\s*(\d+))?$/;

function linesOf(body) {
  return Array.isArray(body) ? body : String(body ?? "").split("\n");
}

function parseEntry(text) {
  const match = text.match(ENTRY_RE);
  if (match === null) return null;
  const pages = match[3].trim().match(PAGES_RE);
  if (pages === null) return null;
  const from = Number(pages[1]);
  const to = pages[2] === undefined ? from : Number(pages[2]);
  return { label: match[1], title: match[2].trim(), from, to };
}

/** 解析书页正文里的 `## 目录`；没有这一节返回 []。 */
export function parseToc(body) {
  const lines = linesOf(body);
  const start = lines.findIndex((line) => line.trim() === HEADING);
  if (start === -1) return [];
  const chapters = [];
  let current = null;
  for (const line of lines.slice(start + 1)) {
    if (CHAPTER_SECTION_RE.test(line)) break;
    const item = line.match(/^(\s*)-\s+(.+)$/);
    if (item === null) continue;
    const entry = parseEntry(item[2].trim());
    if (entry === null) continue;
    const indent = item[1].length;
    if (indent === 0) {
      current = { ...entry, sections: [] };
      chapters.push(current);
    } else if (indent >= 2 && current !== null) {
      current.sections.push(entry);
    }
  }
  return chapters;
}
