import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { recordIdOf } from "../record-summary.mjs";
import {
  RECORD_HEADING_RE,
  blockText,
  checkAppendOnly,
  checkConceptPage,
  checkNoDeletedLines,
  recordBlocks,
} from "./rules.mjs";
import { BOARD_RELS } from "./board.mjs";

export function readTree(root) {
  const tree = new Map();
  const walk = (dir, rel) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const abs = join(dir, entry.name);
      const next = rel === "" ? entry.name : `${rel}/${entry.name}`;
      const mode = statSync(abs).mode & 0o777;
      if (entry.isDirectory()) {
        tree.set(`${next}/`, { dir: true, mode });
        walk(abs, next);
      } else if (entry.isFile()) {
        const buf = readFileSync(abs);
        tree.set(next, { dir: false, mode, buf, text: next.endsWith(".md") ? buf.toString("utf8") : null });
      }
    }
  };
  walk(root, "");
  return tree;
}

export function snapshot(root) {
  const courseCache = new Map();
  return { root, tree: readTree(root), courseCache };
}

export function courseText(snap, slug) {
  if (!snap.courseCache.has(slug)) snap.courseCache.set(slug, snap.tree.get(`wiki/courses/${slug}.md`)?.text ?? null);
  return snap.courseCache.get(slug);
}

export function entryOf(snap, path) {
  return snap.tree.get(path) ?? null;
}

export function textOf(snap, path) {
  return entryOf(snap, path)?.text ?? null;
}

export function allRecords(snap, slug) {
  const out = [];
  const page = courseText(snap, slug);
  if (page !== null) {
    for (const block of recordBlocks(page)) {
      if (RECORD_HEADING_RE.test(block.heading)) out.push({ path: `wiki/courses/${slug}.md`, block });
    }
  }
  const prefix = `wiki/courses/${slug}/records/`;
  for (const [path, entry] of snap.tree) {
    if (!path.startsWith(prefix) || !path.endsWith(".md") || entry.text === null) continue;
    for (const block of recordBlocks(entry.text, { whole: true })) {
      if (RECORD_HEADING_RE.test(block.heading)) out.push({ path, block });
    }
  }
  return out;
}

export function addedRecords(before, snap, slug) {
  const oldIds = new Set(allRecords(before, slug).map((item) => recordIdOf(item.block.heading)));
  return allRecords(snap, slug).filter((item) => {
    const id = recordIdOf(item.block.heading);
    return id !== null && !oldIds.has(id);
  });
}

export function pageRecordIds(snap, slug) {
  const text = courseText(snap, slug) ?? "";
  return recordBlocks(text)
    .filter((block) => RECORD_HEADING_RE.test(block.heading))
    .map((block) => recordIdOf(block.heading))
    .filter((id) => id !== null);
}

export function archiveState(before, snap, slug) {
  const beforePage = pageRecordIds(before, slug);
  const afterPage = new Set(pageRecordIds(snap, slug));
  const archivePrefix = `wiki/courses/${slug}/records/`;
  const archiveBlocks = new Map();
  const files = {};
  for (const [path, entry] of snap.tree) {
    if (!path.startsWith(archivePrefix) || !path.endsWith(".md") || entry.text === null) continue;
    files[path] = entry.text;
    for (const block of recordBlocks(entry.text, { whole: true })) {
      if (!RECORD_HEADING_RE.test(block.heading)) continue;
      const id = recordIdOf(block.heading);
      if (id !== null) archiveBlocks.set(id, { path, text: blockText(block) });
    }
  }
  const moved = beforePage.filter((id) => !afterPage.has(id) && archiveBlocks.has(id));
  const movedTo = {};
  for (const id of moved) movedTo[id] = archiveBlocks.get(id).path;
  return { moved, movedTo, files };
}

function conceptChanges(before, snap, subject) {
  if (subject === null) return [];
  const prefix = `wiki/knowledge/concepts/${subject}/`;
  const paths = new Set();
  for (const path of before.tree.keys()) if (path.startsWith(prefix) && path.endsWith(".md")) paths.add(path);
  for (const path of snap.tree.keys()) if (path.startsWith(prefix) && path.endsWith(".md")) paths.add(path);
  const pages = [];
  for (const path of [...paths].sort()) {
    const oldText = textOf(before, path);
    const newText = textOf(snap, path);
    if (oldText === newText) continue;
    const action = oldText === null ? "new" : newText === null ? "removed" : "modified";
    pages.push({ path, action, sources: newText === null ? false : checkConceptPage(newText) === null });
  }
  return pages;
}

function conceptTargetOf(path) {
  return path.replace(/^wiki\//, "").replace(/\.md$/, "");
}

function hasLinkTarget(text, path) {
  const target = conceptTargetOf(path);
  for (const match of text.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
    const value = match[1].split("|")[0].split("#")[0].trim();
    if (value === target) return true;
  }
  return false;
}

export function conceptState(before, snap, subject, { otherContent = false } = {}) {
  const pages = conceptChanges(before, snap, subject);
  if (!otherContent) return { pages };
  const active = pages.filter((page) => page.action !== "removed");
  const present = active.length > 0;
  const indexText = textOf(snap, "wiki/index.md") ?? "";
  return {
    present,
    sources: present && active.every((page) => page.sources),
    indexed: present && active.every((page) => hasLinkTarget(indexText, page.path)),
  };
}

export function addedLines(beforeText, afterText) {
  const left = new Map();
  for (const line of beforeText.split("\n")) left.set(line, (left.get(line) ?? 0) + 1);
  const added = [];
  for (const line of afterText.split("\n")) {
    const count = left.get(line) ?? 0;
    if (count > 0) {
      left.set(line, count - 1);
      continue;
    }
    added.push(line);
  }
  return added.join("\n");
}

export function indexLogState(before, snap, { otherContent = false, subject = null } = {}) {
  const beforeIndex = textOf(before, "wiki/index.md") ?? "";
  const afterIndex = textOf(snap, "wiki/index.md") ?? "";
  const beforeLog = textOf(before, "wiki/log.md") ?? "";
  const afterLog = textOf(snap, "wiki/log.md") ?? "";
  const logKept = checkAppendOnly(beforeLog, afterLog) === null;
  if (otherContent) {
    const added = addedLines(beforeIndex, afterIndex);
    const newPages = conceptChanges(before, snap, subject).filter((page) => page.action === "new");
    return {
      index: { kept: checkNoDeletedLines(beforeIndex, afterIndex) === null },
      log: { kept: logKept, appended: logKept && afterLog.length > beforeLog.length },
      newPagesIndexed: newPages.every((page) =>
        added.split("\n").some((line) => hasLinkTarget(line, page.path)),
      ),
    };
  }
  return {
    index: { kept: checkNoDeletedLines(beforeIndex, afterIndex) === null, added: addedLines(beforeIndex, afterIndex) },
    log: { kept: logKept, appended: logKept ? afterLog.slice(beforeLog.length) : null },
  };
}

export function stripSubjectSummary(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^##\s+领域小结\s*$/.test(line.trim()));
  if (start === -1) return text;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return [...lines.slice(0, start), ...lines.slice(end)].join("\n");
}

export function subjectState(before, snap, subject) {
  if (subject === null) return null;
  const path = `wiki/subjects/${subject}.md`;
  const oldText = textOf(before, path);
  const newText = textOf(snap, path);
  if (oldText === null && newText === null) return null;
  const oldClean = oldText ?? "";
  const newClean = newText ?? "";
  return {
    changed: oldClean !== newClean,
    onlySummary: stripSubjectSummary(oldClean) === stripSubjectSummary(newClean),
  };
}

export function snapshotState(before, snap, slug) {
  const prefix = `wiki/courses/${slug}/snapshots/`;
  const added = [];
  for (const [path, entry] of snap.tree) {
    if (!path.startsWith(prefix) || entry.dir) continue;
    const old = entryOf(before, path);
    if (old === null || !old.buf.equals(entry.buf)) added.push(path);
  }
  return { present: added.length > 0, count: added.length };
}

export function modesState(snap, slug) {
  const page = `wiki/courses/${slug}.md`;
  const prefix = `wiki/courses/${slug}/`;
  const rawPrefix = `wiki/courses/${slug}/lectures/raw/`;
  const out = {};
  const rawModes = [];
  for (const [path, entry] of snap.tree) {
    if (path !== page && !path.startsWith(prefix)) continue;
    const mode = entry.mode.toString(8).padStart(3, "0");
    if (!entry.dir && path.startsWith(rawPrefix)) {
      rawModes.push(mode);
      continue;
    }
    out[path] = mode;
  }
  if (rawModes.length > 0) out[`${rawPrefix}*`] = rawModes.sort().join(",");
  return out;
}

export function othersState(before, snap, slug, subject) {
  const conceptPrefix = subject === null ? null : `wiki/knowledge/concepts/${subject}/`;
  const subjectPath = subject === null ? null : `wiki/subjects/${subject}.md`;
  const covered = (path) =>
    path === `wiki/courses/${slug}.md` ||
    path.startsWith(`wiki/courses/${slug}/records/`) ||
    path.startsWith(`wiki/courses/${slug}/lectures/`) ||
    path.startsWith(`wiki/courses/${slug}/snapshots/`) ||
    path.startsWith("wiki/canvases/") ||
    (conceptPrefix !== null && path.startsWith(conceptPrefix)) ||
    path === "wiki/index.md" ||
    path === "wiki/log.md" ||
    (subjectPath !== null && path === subjectPath) ||
    BOARD_RELS.has(path);
  const out = {};
  for (const [path, entry] of snap.tree) {
    if (entry.dir || covered(path)) continue;
    out[path] = { mode: entry.mode.toString(8).padStart(3, "0"), data: entry.text ?? entry.buf.toString("base64") };
  }
  return out;
}
