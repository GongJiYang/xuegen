import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listCanvases, patchCanvas } from "../../agent/canvas-store.js";
import { resolveHome } from "../../agent/environment.js";
import { pickSubjectHomeCanvas } from "../../shared/canvas-home.js";
import type { DataResponse } from "../../shared/data-protocol.js";
import type { SubjectRenameCanvas, SubjectRenameRequest, SubjectRenameResult } from "../../shared/subject-structure.js";
import { runScript } from "./scripts.js";

let subjectQueue: Promise<unknown> = Promise.resolve();

function enqueueSubject<T>(task: () => Promise<T>): Promise<T> {
  const run = subjectQueue.then(task, task);
  subjectQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function stamp(now: string): string {
  return now.replace(/[:.]/g, "-");
}

function backupDirFor(home: string, id: string, now: string): string {
  const base = join(home, "backups", "subjects", `${stamp(now)}-${id}`);
  let candidate = base;
  for (let count = 2; existsSync(candidate); count += 1) {
    candidate = `${base}-${count}`;
  }
  return candidate;
}

export function subjectCreateRun(vault: string, title: string, today: string | null): Promise<DataResponse> {
  return enqueueSubject(async () => {
    const args = ["create", vault, "--title", title];
    if (today !== null) args.push("--today", today);
    args.push("--json");
    return runScript("cycle-plan/subjects.mjs", args);
  });
}

function sha256Of(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function recordCanvasBackup(backupDir: string | null, canvasId: string, raw: Buffer): string | null {
  if (backupDir === null || !existsSync(backupDir)) return null;
  const dest = join(backupDir, `canvas-${canvasId}.canvas`);
  writeFileSync(dest, raw);
  const manifestFile = join(backupDir, "manifest.json");
  try {
    if (!existsSync(manifestFile)) return dest;
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as Record<string, unknown>;
    const rel = `canvas-${canvasId}.canvas`;
    const hash = sha256Of(raw);
    const files = Array.isArray(manifest.files) ? manifest.files : [];
    if (!files.includes(rel)) files.push(rel);
    manifest.files = files;
    const checksums = typeof manifest.checksums === "object" && manifest.checksums !== null ? manifest.checksums : {};
    (checksums as Record<string, string>)[rel] = hash;
    manifest.checksums = checksums;
    const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
    entries.push({ path: rel, sha256: hash });
    manifest.entries = entries;
    manifest.canvas = { id: canvasId, path: rel, sha256: hash };
    writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  } catch {
    void 0;
  }
  return dest;
}

function renameHomeCanvas(
  vault: string,
  subjectId: string,
  title: string,
  backupDir: string | null,
  now: string,
): SubjectRenameCanvas {
  let itemId: string | null = null;
  try {
    const items = listCanvases(vault);
    const item = pickSubjectHomeCanvas(items, subjectId);
    if (item === null) {
      return { id: null, changed: false, backup: null, error: "这一科还没有主画布" };
    }
    itemId = item.id;
    if (item.broken === true) {
      return { id: item.id, changed: false, backup: null, error: "主画布打不开，标题没改" };
    }
    const raw = readFileSync(join(vault, "wiki", "canvases", `${item.id}.canvas`));
    const backup = recordCanvasBackup(backupDir, item.id, raw);
    const patched = patchCanvas(vault, item.id, { title, quiet: true }, now);
    if (!patched.changed) {
      return { id: item.id, changed: false, backup, error: "主画布标题已经是这个名字" };
    }
    return { id: item.id, changed: true, backup };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      id: itemId,
      changed: false,
      backup: null,
      error: `主画布没改成：${reason}`,
    };
  }
}

export function subjectRenameRun(vault: string, request: SubjectRenameRequest): Promise<DataResponse> {
  return enqueueSubject(async () => {
    const home = resolveHome();
    const now = new Date().toISOString();
    const backupDir = backupDirFor(home, request.id, now);
    const targetTitle = request.restore?.title ?? request.title;
    const args = ["rename", vault, "--id", request.id, "--title", targetTitle, "--backup", backupDir];
    if (request.restore !== undefined) args.push("--restore", JSON.stringify(request.restore));
    args.push("--json");
    const result = await runScript("cycle-plan/subjects.mjs", args);
    if (!result.ok) return result;
    const data = result.data as SubjectRenameResult;
    const canvas = data.changed
      ? renameHomeCanvas(vault, request.id, data.after.title, data.backup, now)
      : { id: null, changed: false, backup: null, error: "名字没有变化" };
    return { ok: true, data: { ...data, canvas } };
  });
}
