import { addDays } from "./course-schedule.mjs";
import { formatPageList } from "../reading/shelf-after.mjs";

export const AFTER_READ_DAY_CAP = 20;

function pageCount(section) {
  return Math.max(0, section.to - section.from + 1);
}

export function rangePages(from, to) {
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
  const groups = [];
  for (const entry of entries) {
    const parsed = sectionNumbers(entry.label);
    const last = groups[groups.length - 1];
    const continues =
      parsed !== null &&
      last !== undefined &&
      last.parsed !== null &&
      parsed.chapter === last.parsed.chapter &&
      parsed.section === last.last + 1;
    if (continues) {
      last.entries.push(entry);
      last.last = parsed.section;
    } else {
      groups.push({ entries: [entry], parsed, last: parsed === null ? null : parsed.section });
    }
  }
  return groups
    .map((group) =>
      group.entries.length === 1
        ? group.entries[0].label
        : `${group.entries[0].label}–${group.parsed.chapter}.${group.last}`,
    )
    .join("、");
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
