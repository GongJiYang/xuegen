import { existsSync, lstatSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  applySidebarLayoutOp,
  emptySidebarLayout,
  normalizeSidebarLayout,
  parseSidebarLayout,
  sameSidebarLayout,
  serializeSidebarLayout,
  type SidebarLayout,
  type SidebarReadResult,
  type SidebarUpdateOp,
  type SidebarUpdateResult,
} from "../shared/sidebar-layout.js";
import { layoutWith } from "../shared/sidebar-layout-core.js";
import { assertDirSafe, assertTargetInDir, moveFile, withLock, writeAtomic } from "./canvas-fs.js";

const SIDEBAR_FILE = "sidebar.json";
const LOCK_NAME = "sidebar";
const CONFLICT_MESSAGE = "侧栏又有新改动，没撤回";

function readFailure(error: unknown, message: string): Error {
  const wrapped = new Error(message);
  if (typeof error === "object" && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") (wrapped as NodeJS.ErrnoException).code = code;
  }
  return wrapped;
}

function sidebarTarget(vault: string, create: boolean): { dir: string; target: string } {
  const dir = assertDirSafe(vault, create);
  const target = resolve(dir, SIDEBAR_FILE);
  if (dirname(target) !== resolve(dir)) throw new Error("侧栏顺序文件不在 wiki/canvases/ 里。");
  if (existsSync(target)) {
    const stat = lstatSync(target);
    if (stat.isSymbolicLink()) throw new Error("侧栏顺序文件不能是符号链接。");
    if (!stat.isFile()) throw new Error("侧栏顺序文件不是文件。");
    assertTargetInDir(dir, target);
  }
  return { dir, target };
}

function badPath(dir: string, now: string): string {
  const stamp = now.replace(/[^0-9A-Za-z-]/g, "-");
  const base = `sidebar.bad-${stamp}`;
  let candidate = join(dir, `${base}.json`);
  for (let index = 2; existsSync(candidate); index += 1) {
    candidate = join(dir, `${base}-${index}.json`);
  }
  return candidate;
}

function readFileText(target: string): string {
  try {
    return readFileSync(target, "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw readFailure(error, `侧栏顺序文件读不出来：${detail}`);
  }
}

export function readSidebar(vault: string): SidebarReadResult {
  const { target } = sidebarTarget(vault, false);
  if (!existsSync(target)) return { layout: null, bad: false };
  const parsed = parseSidebarLayout(readFileText(target));
  if (!parsed.ok) return { layout: null, bad: true };
  return { layout: parsed.layout, bad: false };
}

function prependKeys(layout: SidebarLayout, keys: readonly string[]): SidebarLayout {
  return layoutWith(layout, { loose: [...keys, ...layout.loose] });
}

function removeKeys(layout: SidebarLayout, remove: ReadonlySet<string>): SidebarLayout {
  const keep = (keys: readonly string[]): string[] => keys.filter((key) => !remove.has(key));
  return layoutWith(layout, {
    pins: keep(layout.pins),
    areas: layout.areas.map((area) => ({ ...area, items: keep(area.items) })),
    loose: keep(layout.loose),
  });
}

function updateInsert(latest: SidebarLayout | null, op: Extract<SidebarUpdateOp, { op: "insert" }>): SidebarLayout {
  if (latest === null) return normalizeSidebarLayout(op.layout);
  const remove = new Set(op.remove ?? []);
  const beforeRemove = new Set([
    ...latest.pins,
    ...latest.areas.flatMap((area) => area.items),
    ...latest.loose,
  ]);
  const removedAny = [...remove].some((key) => beforeRemove.has(key));
  const base = removedAny ? removeKeys(latest, remove) : latest;
  const existing = new Set([
    ...base.pins,
    ...base.areas.flatMap((area) => area.items),
    ...base.loose,
  ]);
  const incoming = [
    ...op.layout.pins,
    ...op.layout.areas.flatMap((area) => area.items),
    ...op.layout.loose,
  ];
  const added: string[] = [];
  const seen = new Set(existing);
  for (const key of incoming) {
    if (seen.has(key)) continue;
    seen.add(key);
    added.push(key);
  }
  if (added.length === 0 && !removedAny) return latest;
  return normalizeSidebarLayout(prependKeys(base, added));
}

export function updateSidebar(vault: string, op: SidebarUpdateOp, now: string): SidebarUpdateResult {
  const { dir, target } = sidebarTarget(vault, true);
  return withLock(dir, LOCK_NAME, () => {
    let latest: SidebarLayout | null = null;
    let bad = false;
    if (existsSync(target)) {
      const stat = lstatSync(target);
      if (stat.isSymbolicLink()) throw new Error("侧栏顺序文件不能是符号链接。");
      if (!stat.isFile()) throw new Error("侧栏顺序文件不是文件。");
      assertTargetInDir(dir, target);
      const parsed = parseSidebarLayout(readFileText(target));
      if (parsed.ok) latest = parsed.layout;
      else {
        moveFile(target, badPath(dir, now));
        bad = true;
      }
    }
    if (op.op === "seed") {
      if (latest !== null) return { layout: latest, previous: latest, bad: false };
      const next = normalizeSidebarLayout(op.layout);
      writeAtomic(dir, target, serializeSidebarLayout(next));
      return { layout: next, previous: null, bad };
    }
    if (op.op === "insert") {
      if (latest === null) {
        const next = normalizeSidebarLayout(op.layout);
        writeAtomic(dir, target, serializeSidebarLayout(next));
        return { layout: next, previous: null, bad };
      }
      const next = updateInsert(latest, op);
      if (next === latest) return { layout: latest, previous: latest, bad: false };
      writeAtomic(dir, target, serializeSidebarLayout(next));
      return { layout: next, previous: latest, bad: false };
    }
    if (op.op === "replace") {
      if (latest !== null) {
        if (!sameSidebarLayout(latest, op.expect)) throw new Error(CONFLICT_MESSAGE);
        const next = normalizeSidebarLayout(op.next);
        if (sameSidebarLayout(next, latest)) return { layout: latest, previous: latest, bad: false };
        writeAtomic(dir, target, serializeSidebarLayout(next));
        return { layout: next, previous: latest, bad: false };
      }
      const next = normalizeSidebarLayout(op.next);
      writeAtomic(dir, target, serializeSidebarLayout(next));
      return { layout: next, previous: null, bad };
    }
    const base = latest ?? emptySidebarLayout();
    const next = normalizeSidebarLayout(applySidebarLayoutOp(base, op, now));
    if (latest !== null && sameSidebarLayout(next, latest)) return { layout: latest, previous: latest, bad: false };
    writeAtomic(dir, target, serializeSidebarLayout(next));
    return { layout: next, previous: latest, bad };
  });
}
