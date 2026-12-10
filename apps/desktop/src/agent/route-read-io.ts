import { execFile, spawn } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { basename, extname, isAbsolute, join, relative } from "node:path";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import type { RouteReadRequest } from "../shared/route-read.js";
import { repoRoot } from "./environment.js";
import { sessionComplete } from "./exercise-complete.js";
import type { RouteReadDeps } from "./route-read.js";

const PLAN_EXTENSIONS = [".md", ".markdown", ".txt"];

function sourceRefOf(path: string, vault: string): string {
  const rel = relative(vault, path);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return basename(path);
  return rel;
}

function pdftotext(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile("pdftotext", ["-layout", path, "-"], { maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`读不了这个 PDF：${stderr.trim() || error.message}`));
        return;
      }
      resolve(stdout);
    });
  });
}

async function readPlan(request: RouteReadRequest, vault: string): Promise<{ plan: string; sourceRef: string }> {
  if (request.text !== undefined) return { plan: request.text, sourceRef: "粘贴的文本" };
  const path = request.path;
  if (path === undefined) throw new Error("没有可读的计划");
  const ext = extname(path).toLowerCase();
  if (PLAN_EXTENSIONS.includes(ext)) {
    return { plan: await readFile(path, "utf8"), sourceRef: sourceRefOf(path, vault) };
  }
  if (ext === ".pdf") {
    return { plan: await pdftotext(path), sourceRef: sourceRefOf(path, vault) };
  }
  throw new Error("只支持 Markdown、纯文本和 PDF");
}

async function readRoute(vault: string): Promise<string | null> {
  try {
    return await readFile(join(vault, "wiki/cycles/route.md"), "utf8");
  } catch {
    return null;
  }
}

async function subjectTitles(vault: string): Promise<string[]> {
  const dir = join(vault, "wiki/subjects");
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const titles: string[] = [];
  for (const name of names.filter((entry) => entry.endsWith(".md")).sort()) {
    const text = await readFile(join(dir, name), "utf8");
    const first = (text.split("\n")[0] ?? "").trim();
    if (first.startsWith("# ")) titles.push(first.slice(2).trim());
  }
  return titles;
}

function stripScriptPrefix(stderr: string): string {
  const text = stderr.trim();
  const prefix = "route-draft: ";
  return text.startsWith(prefix) ? text.slice(prefix.length) : text;
}

function saveDraft(vault: string, slug: string, json: string): Promise<{ ok: true } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    const script = join(repoRoot, "skills/plan-intake/route-draft.mjs");
    const child = spawn(process.execPath, [script, "save", vault, slug, "--json"], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      timeout: 15000,
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", (error) => resolve({ ok: false, error: error.message }));
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ ok: true });
        return;
      }
      resolve({ ok: false, error: stripScriptPrefix(stderr) });
    });
    child.stdin.end(json);
  });
}

export function routeReadDeps(session: AgentSession, vault: string): RouteReadDeps {
  return {
    readPlan: (request) => readPlan(request, vault),
    readRoute: () => readRoute(vault),
    subjects: () => subjectTitles(vault),
    complete: sessionComplete(session),
    save: (slug, json) => saveDraft(vault, slug, json),
  };
}
