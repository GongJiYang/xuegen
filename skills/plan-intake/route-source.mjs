import { parseRoute } from "../cycle-plan/cycle.mjs";
import { parseRouteDraft } from "./route-draft.mjs";

const PRACTICE_TEXT = new Map([
  ["书里的习题", "book"],
  ["题单", "list"],
  ["学根出题", "tutor"],
]);

function frontmatterField(text, key) {
  const fm = /^---\n([\s\S]*?)\n---/.exec(text);
  if (!fm) return "";
  const match = new RegExp(`^${key}:\\s*(.*)$`, "m").exec(fm[1]);
  return match ? match[1].trim() : "";
}

function unquote(value) {
  const trimmed = value.trim();
  const quoted =
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")));
  return quoted ? trimmed.slice(1, -1) : trimmed;
}

function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function weeksOf(row) {
  return Math.max(1, Math.round((daysBetween(row.start, row.end) + 1) / 7));
}

function cycleWeeksOf(rows) {
  const counts = new Map();
  for (const row of rows) {
    if (row.recovery) continue;
    const weeks = weeksOf(row);
    counts.set(weeks, (counts.get(weeks) ?? 0) + 1);
  }
  let best = null;
  for (const [weeks, count] of counts) {
    if (best === null || count > best.count || (count === best.count && weeks < best.weeks)) {
      best = { weeks, count };
    }
  }
  return best === null ? 1 : Math.max(1, best.weeks);
}

function recoveryOf(rows) {
  const index = rows.findIndex((row) => row.recovery);
  if (index === -1) return null;
  let previous = null;
  for (let i = index - 1; i >= 0; i -= 1) {
    if (!rows[i].recovery) {
      previous = rows[i];
      break;
    }
  }
  if (previous === null) return null;
  return { every: Number(previous.id.replace(/^C/, "")), weeks: weeksOf(rows[index]) };
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
}

function materialRows(text) {
  const lines = text.split("\n");
  const head = lines.findIndex((line) => /^##\s+资料\s*$/.test(line));
  if (head === -1) return [];
  const rows = [];
  for (const line of lines.slice(head + 1)) {
    if (/^##\s/.test(line)) break;
    if (!line.trim().startsWith("|")) continue;
    const cells = splitRow(line);
    if (cells[0] === "科目") continue;
    if (/^:?-{2,}:?$/.test(cells[0] ?? "")) continue;
    if (!cells[0]) continue;
    rows.push(cells);
  }
  return rows;
}

function materialFrom(cells) {
  const subject = cells[0];
  const mainline = cells[2] ?? "";
  const at = mainline.indexOf("· ");
  const title = (at === -1 ? mainline : mainline.slice(0, at)).trim() || subject;
  const source = at === -1 ? "" : mainline.slice(at + 2).trim();
  const shelfMatch = /^\[\[shelf\/([^\]|\\]+)\]\]$/.exec(source);
  const shelf = shelfMatch ? shelfMatch[1].trim() : null;
  const ref = shelfMatch || source === "" ? null : source;
  const lessonsText = /^约\s*(\d+)\s*次课$/.exec(cells[4] ?? "");
  const lessons = shelf === null && lessonsText && Number(lessonsText[1]) > 0 ? Number(lessonsText[1]) : null;
  return {
    subject,
    title,
    shelf,
    ref,
    chapters: null,
    lessons,
    practice: PRACTICE_TEXT.get(cells[3] ?? "") ?? null,
  };
}

export function draftFromRoute(text, { slug, deepPerWeek = 4 } = {}) {
  const route = parseRoute(text);
  const title = unquote(frontmatterField(text, "title")) || "当前路线";
  const cycles = route.rows
    .filter((row) => !row.recovery)
    .map((row) => ({ id: row.id, main: row.main, aux: row.aux }));
  return {
    version: 1,
    title,
    source: { ref: "wiki/cycles/route.md" },
    cycles,
    cycleWeeks: cycleWeeksOf(route.rows),
    recovery: recoveryOf(route.rows),
    deepPerWeek,
    materials: materialRows(text).map(materialFrom),
  };
}

export function setMaterial(draft, material) {
  const entry = {
    subject: material.subject ?? null,
    title: material.title ?? null,
    shelf: material.shelf ?? null,
    ref: material.ref ?? null,
    chapters: material.chapters ?? null,
    lessons: material.lessons ?? null,
    practice: material.practice ?? null,
  };
  const next = structuredClone(draft);
  const index = next.materials.findIndex((item) => item.subject === entry.subject);
  if (index === -1) next.materials.push(entry);
  else next.materials[index] = entry;
  parseRouteDraft(JSON.stringify(next));
  return next;
}

export function setShape(draft, shape) {
  const next = structuredClone(draft);
  if (shape.cycleWeeks !== undefined) next.cycleWeeks = shape.cycleWeeks;
  if (shape.deepPerWeek !== undefined) next.deepPerWeek = shape.deepPerWeek;
  if (shape.recovery !== undefined) {
    next.recovery = shape.recovery === null ? null : { every: shape.recovery.every, weeks: shape.recovery.weeks };
  }
  parseRouteDraft(JSON.stringify(next));
  return next;
}

export function unsetMaterial(draft, subject) {
  const next = structuredClone(draft);
  next.materials = next.materials.filter((item) => item.subject !== subject);
  return next;
}

function cycleNumber(id) {
  const match = /^C(\d+)$/.exec(String(id));
  return match === null ? Number.POSITIVE_INFINITY : Number(match[1]);
}

function sameList(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  return a.every((item, index) => item === b[index]);
}

export function routeDiff(draft, route) {
  const rows = route !== null && route !== undefined && Array.isArray(route.rows) ? route.rows : [];
  const started = new Set();
  const routeCycles = new Map();
  for (const row of rows) {
    if (row.recovery) continue;
    if (row.status === "进行中" || row.status === "已完成") {
      started.add(row.id);
      continue;
    }
    routeCycles.set(row.id, row);
  }
  const draftCycles = new Map();
  for (const cycle of Array.isArray(draft?.cycles) ? draft.cycles : []) {
    if (started.has(cycle.id)) continue;
    draftCycles.set(cycle.id, cycle);
  }
  const same = [];
  const changed = [];
  const added = [];
  const removed = [];
  for (const [id, cycle] of draftCycles) {
    const row = routeCycles.get(id);
    if (row === undefined) {
      added.push(id);
      continue;
    }
    const mainSame = sameList(row.main, cycle.main);
    const auxSame = sameList(row.aux, cycle.aux);
    if (mainSame && auxSame) {
      same.push(id);
      continue;
    }
    changed.push({
      id,
      main: mainSame ? null : { from: [...row.main], to: [...cycle.main] },
      aux: auxSame ? null : { from: [...row.aux], to: [...cycle.aux] },
    });
  }
  for (const id of routeCycles.keys()) {
    if (!draftCycles.has(id)) removed.push(id);
  }
  const byNumber = (a, b) => cycleNumber(a.id) - cycleNumber(b.id);
  return {
    same: same.sort((a, b) => cycleNumber(a) - cycleNumber(b)),
    changed: changed.sort(byNumber),
    added: added.sort((a, b) => cycleNumber(a) - cycleNumber(b)),
    removed: removed.sort((a, b) => cycleNumber(a) - cycleNumber(b)),
  };
}
