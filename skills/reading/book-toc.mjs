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

export function parseEntry(text) {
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

const SECTION_RE = /§(\d+)\.(\d+)(?:\s*[–-]\s*(?:(\d+)\.)?(\d+))?/g;
const CHAPTER_RE = /Ch(\d+)(?:\s*[–-]\s*Ch(\d+))?/g;

function chapterNumber(label) {
  const match = /Ch(\d+)/.exec(String(label));
  return match === null ? null : Number(match[1]);
}

function sectionNumbers(label) {
  const match = /§(\d+)\.(\d+)/.exec(String(label));
  if (match === null) return { chapter: null, section: null };
  return { chapter: Number(match[1]), section: Number(match[2]) };
}

function tocUnits(toc) {
  const units = [];
  for (const chapter of Array.isArray(toc) ? toc : []) {
    const chapterNo = chapterNumber(chapter.label);
    const sections = Array.isArray(chapter.sections) ? chapter.sections : [];
    if (sections.length === 0) {
      units.push({
        label: chapter.label,
        from: chapter.from,
        to: chapter.to,
        chapter: chapterNo,
        section: null,
      });
      continue;
    }
    for (const section of sections) {
      const parsed = sectionNumbers(section.label);
      units.push({
        label: section.label,
        from: section.from,
        to: section.to,
        chapter: chapterNo ?? parsed.chapter,
        section: parsed.section,
        chapterFrom: chapter.from,
      });
    }
  }
  return units;
}

function sectionRangeUnits(units, chapterNo, from, endChapterNo, to) {
  if (endChapterNo === chapterNo) {
    return units.filter(
      (unit) =>
        unit.chapter === chapterNo && unit.section !== null && unit.section >= from && unit.section <= to,
    );
  }
  const start = units.findIndex((unit) => unit.chapter === chapterNo && unit.section === from);
  const end = units.findIndex((unit) => unit.chapter === endChapterNo && unit.section === to);
  if (start === -1 || end === -1 || end < start) return [];
  return units.slice(start, end + 1);
}

function chapterRangeUnits(units, from, to) {
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  return units.filter((unit) => unit.chapter !== null && unit.chapter >= low && unit.chapter <= high);
}

function firstSectionByChapter(units) {
  const first = new Map();
  for (const unit of units) {
    if (unit.chapter === null || unit.section === null) continue;
    if (!first.has(unit.chapter)) first.set(unit.chapter, unit);
  }
  return first;
}

function withChapterPreamble(unit, first) {
  if (first !== unit) return unit;
  if (typeof unit.chapterFrom !== "number" || unit.chapterFrom >= unit.from) return unit;
  return { ...unit, from: unit.chapterFrom };
}

export function sectionPages(toc, refsText) {
  const units = tocUnits(toc);
  const firstSections = firstSectionByChapter(units);
  const text = String(refsText ?? "");
  const picked = [];
  for (const match of text.matchAll(SECTION_RE)) {
    const chapterNo = Number(match[1]);
    const from = Number(match[2]);
    const endChapterNo = match[3] === undefined ? chapterNo : Number(match[3]);
    const to = match[4] === undefined ? from : Number(match[4]);
    picked.push(...sectionRangeUnits(units, chapterNo, from, endChapterNo, to));
  }
  for (const match of text.matchAll(CHAPTER_RE)) {
    if (text.slice(match.index + match[0].length).trimStart().startsWith("§")) continue;
    const from = Number(match[1]);
    const to = match[2] === undefined ? from : Number(match[2]);
    picked.push(...chapterRangeUnits(units, from, to));
  }
  const seen = new Set();
  const result = [];
  for (const unit of picked) {
    const adjusted = withChapterPreamble(unit, firstSections.get(unit.chapter));
    if (seen.has(adjusted.label)) continue;
    seen.add(adjusted.label);
    result.push({ label: adjusted.label, from: adjusted.from, to: adjusted.to });
  }
  return result.sort((a, b) => a.from - b.from);
}
