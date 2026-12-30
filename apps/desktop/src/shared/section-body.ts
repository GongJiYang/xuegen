import { extractSectionNumber } from "./section-number.js";

const CHAPTER_NUMBER_RE = /^(?:第\s*\d+\s*章|(?:chapter|ch)\s*\d+\b)/i;

function normalizeTitle(title: string): string {
  return title
    .replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

const NON_BODY_TITLES = new Set([
  "cover",
  "title page",
  "half title",
  "copyright",
  "copyright page",
  "dedication",
  "contents",
  "table of contents",
  "brief contents",
  "preface",
  "foreword",
  "acknowledgments",
  "acknowledgements",
  "about the author",
  "about the authors",
  "list of figures",
  "list of tables",
  "list of symbols",
  "index",
  "bibliography",
  "references",
  "answers",
  "封面",
  "扉页",
  "书名页",
  "版权",
  "版权页",
  "献词",
  "目录",
  "前言",
  "序",
  "序言",
  "致谢",
  "关于作者",
  "作者简介",
  "图目录",
  "表目录",
  "符号表",
  "索引",
  "参考文献",
  "答案",
].map((title) => normalizeTitle(title)));

export function isBodySection(title: string): boolean {
  const normalized = normalizeTitle(title);
  if (extractSectionNumber(normalized) !== null || CHAPTER_NUMBER_RE.test(normalized)) return true;
  return !NON_BODY_TITLES.has(normalized);
}
