import { statSync, watch, type FSWatcher } from "node:fs";
import { join } from "node:path";
import type { AgentToHostMessage } from "../shared/protocol.js";
import { readVaultRoot } from "./data/vault.js";

const IGNORED_DIRS = [".jj", ".git", ".obsidian", "node_modules", "wiki/_generated"];
const IGNORED_SUFFIXES = ["~", ".swp", ".tmp", ".lock"];
const VAULT_WRITE_TOOLS = new Set(["course_close", "course_plan", "calendar_write", "cycle_open", "anki_push"]);
const DEFAULT_DEBOUNCE_MS = 500;
const ROOT_CHECK_MS = 30_000;

function normalizePath(relative: string): string {
  return relative.replace(/\\/g, "/").replace(/^\.\//, "");
}

export function isIgnoredVaultPath(relative: string | null): boolean {
  if (relative === null) return false;
  const path = normalizePath(relative);
  const padded = `/${path}`;
  if (IGNORED_DIRS.some((dir) => padded === `/${dir}` || padded.includes(`/${dir}/`))) return true;
  return IGNORED_SUFFIXES.some((suffix) => path.endsWith(suffix));
}

export interface VaultChangeGate {
  handle(relative: string | null): void;
  stop(): void;
}

function isCanvasPath(relative: string): boolean {
  return normalizePath(relative).startsWith("wiki/canvases/");
}

export function createVaultChangeGate(
  onChange: (scope?: "canvas") => void,
  debounceMs = DEFAULT_DEBOUNCE_MS,
  isDirectory: (relative: string) => boolean = () => false,
): VaultChangeGate {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let allCanvas = true;

  return {
    handle: (relative: string | null): void => {
      if (isIgnoredVaultPath(relative)) return;
      if (relative !== null && isDirectory(normalizePath(relative))) return;
      if (relative === null || !isCanvasPath(relative)) allCanvas = false;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        const scope = allCanvas;
        allCanvas = true;
        if (scope) onChange("canvas");
        else onChange();
      }, debounceMs);
    },
    stop: (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      allCanvas = true;
    },
  };
}

export function startVaultWatch(
  root: string,
  onChange: (scope?: "canvas") => void,
  debounceMs = DEFAULT_DEBOUNCE_MS,
): () => void {
  let watcher: FSWatcher | null = null;

  const isDirectory = (relative: string): boolean => {
    try {
      return statSync(join(root, relative)).isDirectory();
    } catch {
      return false;
    }
  };

  const gate = createVaultChangeGate(onChange, debounceMs, isDirectory);

  const stop = (): void => {
    gate.stop();
    const current = watcher;
    watcher = null;
    if (current === null) return;
    try {
      current.close();
    } catch (error) {
      console.error("[main] 关闭库变化监听失败:", error);
    }
  };

  try {
    watcher = watch(root, { recursive: true }, (_event, filename) => {
      gate.handle(filename === null ? null : String(filename));
    });
  } catch (error) {
    console.error("[main] 无法监听库目录，界面退回按回答结束 / 获焦 / 跨日刷新:", error);
    return () => gate.stop();
  }

  watcher.on("error", (error: Error) => {
    console.error("[main] 库变化监听中断，界面退回按回答结束 / 获焦 / 跨日刷新:", error);
    stop();
  });

  return stop;
}

export function watchVault(onChange: (scope?: "canvas") => void, debounceMs = DEFAULT_DEBOUNCE_MS): () => void {
  let root: string | null = null;
  let stop: () => void = () => undefined;

  const sync = (): void => {
    const next = readVaultRoot();
    if (next === root) return;
    stop();
    root = next;
    if (next === null) return;
    stop = startVaultWatch(
      next,
      () => {
        sync();
        onChange();
      },
      debounceMs,
    );
  };

  sync();
  const timer = setInterval(sync, ROOT_CHECK_MS);
  timer.unref?.();
  return sync;
}

export function isVaultWriteTool(message: AgentToHostMessage): boolean {
  if (message.type !== "tool-call") return false;
  return message.call.status === "success" && VAULT_WRITE_TOOLS.has(message.call.toolName);
}
