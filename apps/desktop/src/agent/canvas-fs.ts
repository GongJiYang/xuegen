import { randomBytes } from "node:crypto";
import {
  closeSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { isCanvasId } from "../shared/canvas-doc.js";

const LOCK_RETRY_MS = 20;
const LOCK_WAIT_MS = 2000;
const LOCK_STALE_MS = 10_000;

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function withinDir(child: string, parent: string): boolean {
  return child === parent || child.startsWith(`${parent}${sep}`);
}

export function canvasesDir(vault: string): string {
  return join(vault, "wiki", "canvases");
}

export function assertDirSafe(vault: string, create: boolean): string {
  const dir = canvasesDir(vault);
  let vaultReal: string | null = null;
  try {
    vaultReal = realpathSync(vault);
  } catch {
    vaultReal = null;
  }
  const check = (): boolean => {
    let stat;
    try {
      stat = lstatSync(dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
    if (stat.isSymbolicLink()) throw new Error("画布目录不能是符号链接。");
    if (!stat.isDirectory()) throw new Error("画布目录不是目录。");
    if (vaultReal !== null) {
      const dirReal = realpathSync(dir);
      if (!withinDir(dirReal, vaultReal)) throw new Error("画布目录不在库内。");
    }
    return true;
  };
  const exists = check();
  if (!exists && create) {
    mkdirSync(dir, { recursive: true });
    if (!check()) throw new Error("画布目录创建失败。");
  }
  return dir;
}

export function canvasTarget(vault: string, id: string): { dir: string; target: string } {
  if (!isCanvasId(id)) throw new Error("画布 id 不合法。");
  const dir = assertDirSafe(vault, false);
  const target = resolve(dir, `${id}.canvas`);
  if (dirname(target) !== resolve(dir)) throw new Error("画布路径不在 wiki/canvases/ 里。");
  if (existsSync(target)) {
    const dirReal = realpathSync(dir);
    const fileReal = realpathSync(target);
    if (!withinDir(fileReal, dirReal)) throw new Error("画布路径不在 wiki/canvases/ 里。");
  }
  return { dir, target };
}

export function assertTargetInDir(dir: string, target: string): void {
  const dirReal = realpathSync(dir);
  const fileReal = realpathSync(target);
  if (!withinDir(fileReal, dirReal)) throw new Error("画布路径不在 wiki/canvases/ 里。");
}

export function withLock<T>(dir: string, id: string, run: () => T): T {
  const lock = join(dir, `.${id}.lock`);
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      const fd = openSync(lock, "wx");
      try {
        writeSync(fd, String(process.pid));
      } finally {
        closeSync(fd);
      }
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      let stat;
      try {
        stat = statSync(lock);
      } catch {
        continue;
      }
      if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
        try {
          unlinkSync(lock);
        } catch {
          void 0;
        }
        continue;
      }
      if (Date.now() >= deadline) throw new Error("画布正在被另一处写，稍后再试");
      sleepSync(LOCK_RETRY_MS);
    }
  }
  try {
    return run();
  } finally {
    try {
      unlinkSync(lock);
    } catch {
      void 0;
    }
  }
}

export function writeAtomic(dir: string, target: string, text: string): void {
  const tmp = join(dir, `.${basename(target)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    writeFileSync(tmp, text, "utf8");
    renameSync(tmp, target);
  } catch (error) {
    try {
      unlinkSync(tmp);
    } catch {
      void 0;
    }
    throw error;
  }
}

export function moveFile(from: string, to: string): void {
  try {
    renameSync(from, to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    copyFileSync(from, to);
    unlinkSync(from);
  }
}
