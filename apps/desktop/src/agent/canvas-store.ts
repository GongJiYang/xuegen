import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  applyCanvasPatch,
  canvasIdFor,
  emptyCanvasDoc,
  isCanvasId,
  parseCanvasDoc,
  serializeCanvasDoc,
  type CanvasDoc,
  type CanvasListItem,
  type CanvasPatch,
  type CanvasTrashEntry,
} from "../shared/canvas-doc.js";
import { canvasTypeOf, type CanvasType } from "../shared/canvas-types.js";
import { hydratePageOffsets } from "./canvas/hydrate.js";
import {
  assertDirSafe,
  assertTargetInDir,
  canvasTarget,
  moveFile,
  withLock,
  writeAtomic,
} from "./canvas-fs.js";

const TITLE_LIMIT = 80;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDay(value: string): boolean {
  if (!DAY_RE.test(value)) return false;
  const [year = 0, month = 0, day = 0] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function readFailure(error: unknown, message: string): Error {
  const wrapped = new Error(message);
  if (typeof error === "object" && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") (wrapped as NodeJS.ErrnoException).code = code;
  }
  return wrapped;
}

function scanCanvasDir(dir: string): CanvasListItem[] {
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => name.endsWith(".canvas"));
  } catch {
    return [];
  }
  const entries: CanvasListItem[] = [];
  for (const name of names) {
    const id = name.slice(0, -".canvas".length);
    if (!isCanvasId(id)) continue;
    const file = join(dir, name);
    let mtimeIso: string;
    try {
      mtimeIso = statSync(file).mtime.toISOString();
    } catch {
      continue;
    }
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      entries.push({ id, title: "", subject: null, type: "note", created: "", updated: mtimeIso, worked: mtimeIso, nodes: 0, broken: true });
      continue;
    }
    const parsed = parseCanvasDoc(text);
    if (!parsed.ok) {
      entries.push({ id, title: "", subject: null, type: "note", created: "", updated: mtimeIso, worked: mtimeIso, nodes: 0, broken: true });
      continue;
    }
    const updated = parsed.doc.xuegen.updated === "" ? mtimeIso : parsed.doc.xuegen.updated;
    const worked = parsed.doc.xuegen.worked === undefined ? updated : parsed.doc.xuegen.worked;
    const hasMaterial = parsed.doc.nodes.some((node) => node.xuegen.kind === "material");
    const learningKey = parsed.doc.xuegen.learning;
    const lessons = parsed.doc.xuegen.lessons;
    const learningEntry = learningKey === undefined ? undefined : lessons?.[learningKey];
    const finished = Object.entries(lessons ?? {})
      .filter(([, entry]) => entry.finish !== undefined)
      .map(([key]) => key);
    entries.push({
      id,
      title: parsed.doc.xuegen.title,
      subject: parsed.doc.xuegen.subject,
      type: canvasTypeOf({
        type: parsed.doc.xuegen.type,
        home: parsed.doc.xuegen.home === true,
        hasMaterial,
      }),
      created: parsed.doc.xuegen.created,
      updated,
      worked,
      nodes: parsed.doc.nodes.length,
      ...(parsed.doc.xuegen.home === true ? { home: true as const } : {}),
      ...(learningEntry === undefined
        ? {}
        : { learning: { course: learningEntry.course, lesson: learningEntry.lesson, topic: learningEntry.topic } }),
      ...(finished.length === 0 ? {} : { finished }),
    });
  }
  return entries.sort((a, b) => {
    const ta = Date.parse(a.updated);
    const tb = Date.parse(b.updated);
    const na = Number.isNaN(ta) ? 0 : ta;
    const nb = Number.isNaN(tb) ? 0 : tb;
    if (na !== nb) return nb - na;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function listCanvases(vault: string): CanvasListItem[] {
  return scanCanvasDir(assertDirSafe(vault, false));
}

export function listTrashedCanvases(home: string): CanvasTrashEntry[] {
  return scanCanvasDir(join(home, "trash", "canvases"));
}

function canvasIdsIn(dir: string): string[] {
  try {
    return readdirSync(dir)
      .filter((name) => name.endsWith(".canvas"))
      .map((name) => name.slice(0, -".canvas".length));
  } catch {
    return [];
  }
}

function originalCanvasId(id: string): string {
  return id.replace(/-\d+$/, "");
}

function nextRestoreId(id: string, existing: string[]): string {
  const dated = /^(\d{4}-\d{2}-\d{2})-\d{2,3}$/.exec(id);
  if (dated !== null) return canvasIdFor(dated[1] ?? "", existing);
  const used = new Set(existing);
  for (let index = 2; ; index += 1) {
    const candidate = `${id}-${index}`;
    if (!used.has(candidate)) return candidate;
  }
}

export function readCanvas(vault: string, id: string): CanvasDoc {
  const { target } = canvasTarget(vault, id);
  if (!existsSync(target)) throw new Error("找不到画布。");
  let text: string;
  try {
    text = readFileSync(target, "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw readFailure(error, `画布读不出来：${detail}`);
  }
  const parsed = parseCanvasDoc(text);
  if (!parsed.ok) throw new Error(`画布文件损坏：${parsed.reason}`);
  return hydratePageOffsets(vault, parsed.doc);
}

export function createCanvas(
  vault: string,
  input: { title: string; subject: string | null; today: string; now: string; home?: true; type?: CanvasType; worked?: string },
  home: string,
): { id: string; doc: CanvasDoc } {
  if (!isRealDay(input.today)) throw new Error("画布日期不合法。");
  if (input.title.length > TITLE_LIMIT) throw new Error(`画布标题超过上限 ${TITLE_LIMIT} 字。`);
  const dir = assertDirSafe(vault, true);
  const trashIds = canvasIdsIn(join(home, "trash", "canvases")).flatMap((id) => [id, originalCanvasId(id)]);
  const existing = [...canvasIdsIn(dir), ...trashIds];
  for (;;) {
    const id = canvasIdFor(input.today, existing);
    const target = join(dir, `${id}.canvas`);
    let created: CanvasDoc | null = null;
    try {
      withLock(dir, id, () => {
        if (existsSync(target)) throw new Error("__exists");
        const doc = emptyCanvasDoc({ title: input.title, subject: input.subject, now: input.now });
        doc.xuegen.worked = input.worked ?? input.now;
        if (input.type !== undefined) doc.xuegen.type = input.type;
        if (input.home === true) doc.xuegen.home = true;
        writeAtomic(dir, target, serializeCanvasDoc(doc));
        created = doc;
      });
    } catch (error) {
      if (error instanceof Error && error.message === "__exists") {
        existing.push(id);
        continue;
      }
      throw error;
    }
    if (created !== null) return { id, doc: created };
  }
}

export function patchCanvas(
  vault: string,
  id: string,
  patch: CanvasPatch,
  now: string,
): { doc: CanvasDoc; changed: boolean } {
  const { dir, target } = canvasTarget(vault, id);
  if (!existsSync(dir)) throw new Error("找不到画布。");
  return withLock(dir, id, () => {
    if (!existsSync(target)) throw new Error("找不到画布。");
    assertTargetInDir(dir, target);
    let text: string;
    try {
      text = readFileSync(target, "utf8");
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw readFailure(error, `画布读不出来：${detail}`);
    }
    const parsed = parseCanvasDoc(text);
    if (!parsed.ok) throw new Error(`画布文件损坏：${parsed.reason}`);
    const result = applyCanvasPatch(parsed.doc, patch, now);
    if (!result.ok) throw new Error(result.reason);
    if (!result.changed) return { doc: hydratePageOffsets(vault, result.doc), changed: false };
    writeAtomic(dir, target, serializeCanvasDoc(result.doc));
    return { doc: hydratePageOffsets(vault, result.doc), changed: true };
  });
}

export function trashCanvas(vault: string, home: string, id: string): { id: string; file: string } {
  const { dir, target } = canvasTarget(vault, id);
  if (!existsSync(dir)) throw new Error("找不到画布。");
  return withLock(dir, id, () => {
    if (!existsSync(target)) throw new Error("找不到画布。");
    assertTargetInDir(dir, target);
    const trashDir = join(home, "trash", "canvases");
    mkdirSync(trashDir, { recursive: true });
    let destId = id;
    let dest = join(trashDir, `${destId}.canvas`);
    for (let count = 2; existsSync(dest); count += 1) {
      destId = `${id}-${count}`;
      dest = join(trashDir, `${destId}.canvas`);
    }
    moveFile(target, dest);
    return { id: destId, file: dest };
  });
}

export function restoreCanvas(vault: string, home: string, id: string): { id: string; file: string } {
  if (!isCanvasId(id)) throw new Error("画布编号不合法。");
  const source = join(home, "trash", "canvases", `${id}.canvas`);
  if (!existsSync(source)) throw new Error("回收站里没有这张画布。");
  const dir = assertDirSafe(vault, true);
  return withLock(dir, id, () => {
    let targetId = id;
    let target = resolve(dir, `${targetId}.canvas`);
    if (dirname(target) !== resolve(dir)) throw new Error("画布路径不在 wiki/canvases/ 里。");
    if (existsSync(target)) {
      targetId = nextRestoreId(id, canvasIdsIn(dir));
      target = resolve(dir, `${targetId}.canvas`);
      if (dirname(target) !== resolve(dir)) throw new Error("画布路径不在 wiki/canvases/ 里。");
    }
    if (existsSync(target)) throw new Error("画布放不回去了。");
    moveFile(source, target);
    return { id: targetId, file: target };
  });
}
