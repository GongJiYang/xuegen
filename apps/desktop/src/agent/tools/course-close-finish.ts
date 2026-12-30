import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { historyFromEntries } from "../history.js";
import { canvasLectureRawMarkdown, lectureRawMarkdown } from "../lecture-raw.js";
import { localDate } from "../run-log-file.js";

export type WriteLectureFile = (path: string, text: string) => void;

export interface CourseCloseFinishOptions {
  slug: string;
  record: string;
  lectureText: string;
}

const FINISH_ACTIONS = new Set([
  "stage",
  "add",
  "archive",
  "check",
  "commit",
  "abort",
  "after-read",
  "snapshot",
]);
const SLUG_RE = /^[a-z0-9-]+$/;
const MARKER = ".canvas-finish";

export function defaultWriteLectureFile(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, "utf8");
}

export function saveLectureRaw(
  staging: string,
  sessionManager: ExtensionToolContext["sessionManager"],
  writeFile: WriteLectureFile = defaultWriteLectureFile,
  now: Date = new Date(),
): string {
  const manifest = JSON.parse(readFileSync(join(staging, "manifest.json"), "utf8")) as { slug?: unknown };
  const slug = manifest.slug;
  if (typeof slug !== "string" || !SLUG_RE.test(slug)) {
    throw new Error("manifest.json 里没有可用的 slug");
  }
  const sessionId = sessionManager.getSessionId();
  const date = localDate(now);
  const { messages } = historyFromEntries(sessionManager.getBranch(), "lecture");
  const relative = join("wiki", "courses", slug, "lectures", "raw", `${date}-${sessionId.slice(0, 8)}.md`);
  writeFile(join(staging, relative), lectureRawMarkdown({ messages, slug, date, sessionId }));
  return relative;
}

export function saveCanvasLectureRaw(
  staging: string,
  finish: CourseCloseFinishOptions,
  writeFile: WriteLectureFile = defaultWriteLectureFile,
): string {
  const date = finish.record.slice(0, 10);
  const id = finish.record.slice(-2);
  const relative = join(
    "wiki",
    "courses",
    finish.slug,
    "lectures",
    "raw",
    `${date}-${id}.md`,
  );
  writeFile(
    join(staging, relative),
    canvasLectureRawMarkdown({ slug: finish.slug, date, id, body: finish.lectureText }),
  );
  return relative;
}

export function checkFinishCall(
  action: string,
  params: { slug?: string | undefined; label?: string | undefined },
  finish: CourseCloseFinishOptions,
): void {
  if (!FINISH_ACTIONS.has(action)) {
    throw new Error(`补写时不能用 ${action}：补写只做 stage、add、archive、check、commit、abort、after-read、snapshot。`);
  }
  if (action === "stage" && params.slug !== undefined && params.slug !== finish.slug) {
    throw new Error(`补写只能写这门课（${finish.slug}），不能写别的课。`);
  }
  if (action === "commit" && params.label !== undefined && params.label !== "收课") {
    throw new Error("补写时 commit 只能不带 label 或写「收课」。");
  }
}

export function finishStageParams<T extends { action: string; slug?: string | undefined; record?: string | undefined }>(
  params: T,
  finish: CourseCloseFinishOptions | undefined,
): T {
  if (finish === undefined || params.action !== "stage") return params;
  return { ...params, slug: finish.slug, record: finish.record };
}

export function writeFinishMarker(
  stdout: string,
  finish: CourseCloseFinishOptions,
  writeFile: WriteLectureFile = defaultWriteLectureFile,
): void {
  let staging: unknown;
  try {
    staging = (JSON.parse(stdout.trim()) as { staging?: unknown }).staging;
  } catch {
    staging = undefined;
  }
  if (typeof staging !== "string" || staging === "") {
    throw new Error("stage 的输出里没有暂存目录。");
  }
  writeFile(join(staging, MARKER), finish.record);
}
