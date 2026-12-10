import { addDays } from "./course-schedule.mjs";
import { formatPageList } from "../reading/shelf-after.mjs";

export const AFTER_READ_DAY_CAP = 20;

function pageCount(section) {
  return Math.max(0, section.to - section.from + 1);
}

function rangePages(from, to) {
  const pages = [];
  for (let page = from; page <= to; page += 1) pages.push(page);
  return pages;
}

function sectionNumbers(label) {
  const match = /§(\d+)\.(\d+)/.exec(String(label));
  if (match === null) return null;
  return { chapter: Number(match[1]), section: Number(match[2]) };
}

function joinLabel(entries) {
  if (entries.length === 1) return entries[0].label;
  const parsed = entries.map((entry) => sectionNumbers(entry.label));
  const first = parsed[0];
  const consecutive = parsed.every(
    (item, index) =>
      item !== null &&
      first !== null &&
      item.chapter === first.chapter &&
      item.section === first.section + index,
  );
  if (consecutive) return `${entries[0].label}–${first.chapter}.${parsed[parsed.length - 1].section}`;
  return entries.map((entry) => entry.label).join("、");
}

export function afterReadParts(sections, startDate, cap = AFTER_READ_DAY_CAP) {
  const limit = cap > 0 ? cap : AFTER_READ_DAY_CAP;
  const parts = [];
  let date = startDate;
  let bucket = null;
  const flush = () => {
    if (bucket === null) return;
    parts.push({ label: joinLabel(bucket.entries), pages: formatPageList(bucket.pages), date });
    date = addDays(date, 1);
    bucket = null;
  };
  for (const section of Array.isArray(sections) ? sections : []) {
    const pages = pageCount(section);
    if (pages <= 0) continue;
    if (pages > limit) {
      flush();
      const count = Math.ceil(pages / limit);
      for (let index = 0; index < count; index += 1) {
        const from = section.from + index * limit;
        const to = Math.min(section.to, from + limit - 1);
        parts.push({
          label: `${section.label}（${index + 1}/${count}）`,
          pages: formatPageList(rangePages(from, to)),
          date,
        });
        date = addDays(date, 1);
      }
      continue;
    }
    if (bucket !== null && bucket.total + pages > limit) flush();
    if (bucket === null) bucket = { entries: [], pages: [], total: 0 };
    bucket.entries.push(section);
    bucket.pages.push(...rangePages(section.from, section.to));
    bucket.total += pages;
  }
  flush();
  return parts;
}
