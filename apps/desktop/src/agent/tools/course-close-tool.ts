/**
 * `course_close`: the close transaction as a dedicated tool (阶段 3c,
 * docs/platform/STAGE3-DESIGN.md「与 4a 的关系」, STAGE4A-DESIGN.md §1).
 *
 * The model no longer reaches the script through `bash`: this tool runs
 * `skills/course/course-close.mjs` in the agent's own Node (the same
 * `ELECTRON_RUN_AS_NODE=1` child-process pattern `main/data/scripts.ts`
 * uses), outside the shell sandbox. Who may call it and on which staging
 * directory is the guard's call (`guard/roles.ts`); here the tool only maps
 * the call to argv and hands the script's stdout back to the model — a failed
 * `check` exits non-zero while its JSON problems are still on stdout, so the
 * output is returned, not thrown.
 *
 * Pi values stay behind a dynamic import: `session.ts` applies the
 * environment isolation before Pi loads (see its header), so `Type` is
 * fetched inside the factory, not at module top.
 */

import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type {
  AgentToolResult,
  ExtensionFactory,
  ExtensionToolContext,
} from "@earendil-works/pi-coding-agent";
import { historyFromEntries } from "../history.js";
import { lectureRawMarkdown } from "../lecture-raw.js";
import { localDate } from "../run-log-file.js";
import { readVaultRoot } from "../guard/facts.js";
import { runScript, type RunExecFile } from "./run-script.js";

export type { RunExecFile } from "./run-script.js";

/** Writes one file, creating its folder; injectable so tests need no disk. */
export type WriteLectureFile = (path: string, text: string) => void;

export function defaultWriteLectureFile(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, "utf8");
}

export interface CourseCloseToolOptions {
  /** Repository root, where `skills/` lives. */
  repo: string;
  /** `XUEGEN_HOME`; `wiki.json` inside it names the vault. */
  home: string;
  /** The session workspace; `stage` / `undo` pass it as `--workspace`. */
  cwd: string;
  /** Injectable for tests: the child spawn. Defaults to `node:child_process`'s. */
  execFile?: RunExecFile;
  /** Injectable for tests: the lecture-raw write. Defaults to `node:fs`. */
  writeFile?: WriteLectureFile;
  now?: () => Date;
}

/** The actions the tool schema accepts, in the order the flow uses them. */
export type CloseAction =
  | "stage"
  | "add"
  | "archive"
  | "check"
  | "commit"
  | "abort"
  | "after-read"
  | "shift"
  | "brief"
  | "undo"
  | "snapshot";

/**
 * What `commit` calls the jj commit: 「收课」 by default, 「存档点」 for a
 * mid-session save (long sessions stage → edit Next Session → commit), and
 * 「偏好」 for a lesson-time teaching preference (「以后讲离散都…」) written
 * into the subject page's `## 讲解偏好` section. 「讲义」 is the `lecture-notes`
 * skill's one-file write under `wiki/courses/<slug>/lectures/`. `undo` only
 * looks for 「收课 <slug> <date>」, so none of the other labels is undone by it.
 * The schema leaves `label` a free string — `after-read` uses the same flag for
 * the after-reading range (e.g. §1.1–1.4) — so the commit values are checked
 * here at argv time instead.
 */
export type CommitLabel = "收课" | "存档点" | "偏好" | "讲义";
const COMMIT_LABELS: readonly CommitLabel[] = ["收课", "存档点", "偏好", "讲义"];

const SCRIPT = join("skills", "course", "course-close.mjs");

const SLUG_RE = /^[a-z0-9-]+$/;

export function checkToday(today: string | undefined, localToday: string): string | null {
  if (today === undefined || today === "") return null;
  if (today === localToday) return null;
  return `today 写成了 ${today}，本机今天是 ${localToday}。不要填 today，工具会用本机日期。`;
}

/**
 * Export the session transcript into the close staging directory (#414 1/4).
 *
 * It is written before the script's `commit`, so the raw text rides the same
 * check/lock/jj commit as the rest of the close. Any failure here is the
 * caller's to swallow: a missing transcript must never stop the close itself.
 */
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

/**
 * Map a tool call to the script's argv (always with `--json` so a failing
 * `check` still prints its problems for the model to read).
 *
 * Missing required parameters throw in Chinese — Pi turns the throw into a
 * failed tool result, which tells the model exactly which field to fill.
 */
export function courseCloseArgs(
  params: {
    action: CloseAction;
    slug?: string | undefined;
    staging?: string | undefined;
    path?: string | undefined;
    today?: string | undefined;
    end?: string | undefined;
    label?: string | undefined;
    report?: string | undefined;
    out?: string | undefined;
    pages?: string | undefined;
    date?: string | undefined;
    lesson?: string | undefined;
  },
  vault: string,
  cwd: string,
): string[] {
  switch (params.action) {
    case "stage":
      if (params.slug === undefined) throw new Error("course_close stage 缺少 slug：要收哪门课。");
      return [
        "stage",
        vault,
        params.slug,
        "--workspace",
        cwd,
        ...(params.today ? ["--today", params.today] : []),
        "--json",
      ];
    case "archive":
      if (params.staging === undefined) throw new Error("course_close archive 缺少 staging。");
      return ["archive", params.staging, "--json"];
    case "add":
      if (params.staging === undefined) throw new Error("course_close add 缺少 staging：哪个暂存目录。");
      if (params.path === undefined)
        throw new Error("course_close add 缺少 path：要复制进暂存的库内相对路径。");
      return ["add", params.staging, params.path, "--json"];
    case "check":
      if (params.staging === undefined) throw new Error(`course_close ${params.action} 缺少 staging。`);
      return [params.action, params.staging, "--json"];
    case "commit":
      if (params.staging === undefined) throw new Error(`course_close ${params.action} 缺少 staging。`);
      if (params.label !== undefined && !COMMIT_LABELS.includes(params.label as CommitLabel)) {
        throw new Error("course_close commit 的 label 只能是 收课、存档点、偏好 或 讲义。");
      }
      // 存档点（长会话中途保存）不能记成「收课」，否则 undo 会撤错那次提交；
      // 课上记的讲解偏好同理（--label 偏好）。
      return ["commit", params.staging, ...(params.label ? ["--label", params.label] : []), "--json"];
    case "abort":
      if (params.staging === undefined) throw new Error("course_close abort 缺少 staging。");
      return ["abort", params.staging, "--json"];
    case "after-read":
      if (params.staging === undefined) throw new Error("course_close after-read 缺少 staging。");
      if (params.label === undefined)
        throw new Error("course_close after-read 缺少 label：课后读的范围（如 §1.1–1.4）。");
      if (params.pages === undefined)
        throw new Error("course_close after-read 缺少 pages：课后读的页码（如 1–5、7–12）。");
      if (params.date === undefined)
        throw new Error("course_close after-read 缺少 date：排在哪天读（YYYY-MM-DD）。");
      return [
        "after-read",
        params.staging,
        "--label",
        params.label,
        "--pages",
        params.pages,
        "--date",
        params.date,
        "--json",
      ];
    case "brief":
      if (params.slug === undefined) throw new Error("course_close brief 缺少 slug：要开哪门课。");
      return [
        "brief",
        vault,
        params.slug,
        "--workspace",
        cwd,
        ...(params.today ? ["--today", params.today] : []),
        ...(params.lesson ? ["--lesson", params.lesson] : []),
        "--json",
      ];
    case "shift":
      if (params.slug === undefined) throw new Error("course_close shift 缺少 slug：要顺延哪门课。");
      return [
        "shift",
        vault,
        params.slug,
        "--workspace",
        cwd,
        ...(params.today ? ["--today", params.today] : []),
        ...(params.end ? ["--end", params.end] : []),
        "--json",
      ];
    case "undo":
      if (params.slug === undefined) throw new Error("course_close undo 缺少 slug：要撤销哪门课的收课。");
      return ["undo", vault, params.slug, "--workspace", cwd, "--json"];
    case "snapshot":
      if (params.staging === undefined) throw new Error("course_close snapshot 缺少 staging：哪个暂存目录。");
      if (params.report === undefined) throw new Error("course_close snapshot 缺少 report：暂存目录里的报告 JSON 相对路径。");
      if (params.out === undefined) throw new Error("course_close snapshot 缺少 out：暂存目录里的 PNG 相对路径。");
      return ["snapshot", params.staging, params.report, params.out, "--json"];
  }
}

/** Save the raw transcript, returning the note to append; never blocks the close. */
function trySaveLectureRaw(
  staging: string,
  ctx: ExtensionToolContext | undefined,
  writeFile: WriteLectureFile,
): string {
  if (ctx === undefined) return "";
  try {
    saveLectureRaw(staging, ctx.sessionManager, writeFile);
    return "";
  } catch (error) {
    return `\n（原文没存上：${error instanceof Error ? error.message : String(error)}）`;
  }
}

/**
 * The extension factory. Registered in `session.ts` after the guard so the
 * role check on `course_close` calls is already in place.
 */
export function createCourseCloseExtension(options: CourseCloseToolOptions): ExtensionFactory {
  // Read once: the option is a capability, not state that changes per call.
  const exec: RunExecFile = options.execFile ?? execFile;
  const write: WriteLectureFile = options.writeFile ?? defaultWriteLectureFile;
  const clock: () => Date = options.now ?? (() => new Date());
  return async (pi) => {
    const { Type } = await import("typebox");
    pi.registerTool({
      name: "course_close",
      label: "收课",
      description:
        "收课事务：stage 开始暂存 → 在暂存目录里改文件 → check 校验 → commit 一次提交；check 输出里的 warnings 要先处理再 commit。" +
        "add 把已有页复制进暂存；abort 放弃；undo 撤销最近一次收课。brief 开课取信息，只读（不改任何文件），返回开课要用的 brief：今天这节或 lesson 点名的那节、下一节、主项/辅助、Key Facts、Next Session、最新一条记录、讲解偏好（profile 与科目页）、课后读候选（brief.afterRead.sections：这节各小节页码；学习设定开了课后读时，收课时只写今天实际讲到的页，日期今天，调一次 after-read）、书。shift 只在用户明确说要把没学的往后推时用（一步完成暂存、校验、提交）。snapshot 在暂存里生成收课截图（沙盒外跑，bash 起不了 Chrome）。after-read 把课后读写进课程页的「## 课后读」一节（课后读只存这一处）。课程页和概念页只能经这个工具写；本科目页用 add 复制进来后只许改它的「讲解偏好」一节（commit 带 label 偏好）。" +
        "stage 返回的 brief 里有今天这节、记录编号、课后读候选（brief.afterRead.sections：这节各小节页码；学习设定开了课后读时，收课时只写今天实际讲到的页，日期今天，调一次 after-read）、要不要归档、概念目录，直接用，不用再翻文件。archive 把超出 2 条的旧学习记录挪进按月归档并写好归档行。commit（收课）时会把这节课的对话原文一并存进 `wiki/courses/<课>/lectures/raw/`。",
      parameters: Type.Object({
        action: Type.Union(
          [
            Type.Literal("stage"),
            Type.Literal("add"),
            Type.Literal("archive"),
            Type.Literal("check"),
            Type.Literal("commit"),
            Type.Literal("abort"),
            Type.Literal("after-read"),
            Type.Literal("shift"),
            Type.Literal("brief"),
            Type.Literal("undo"),
            Type.Literal("snapshot"),
          ],
          {
            description:
              "stage 开始暂存；add 把已有页复制进暂存（改已有页之前必须先 add）；archive 把超出 2 条的旧学习记录挪进按月归档；check 校验；commit 校验并一次提交；abort 放弃暂存；undo 撤销最近一次收课。after-read 把一条课后读写进暂存课程页的「## 课后读」，随这次收课一笔提交。brief 开课取信息，只读（不改任何文件），返回开课要用的 brief：今天这节或 lesson 点名的那节、下一节、主项/辅助、Key Facts、Next Session、最新一条记录、讲解偏好（profile 与科目页）、课后读候选（brief.afterRead.sections：这节各小节页码；学习设定开了课后读时，收课时只写今天实际讲到的页，日期今天，调一次 after-read）、书。shift 只在用户明确说要把没学的往后推时用（一步完成暂存、校验、提交）。snapshot 在暂存里生成收课截图（沙盒外跑，bash 起不了 Chrome）。",
          },
        ),
        slug: Type.Optional(Type.String({ description: "课程 slug（stage、brief、shift、undo 必填）" })),
        staging: Type.Optional(
          Type.String({ description: "暂存目录（add、archive、check、commit、abort、after-read、snapshot 必填；stage 输出它）" }),
        ),
        path: Type.Optional(Type.String({ description: "库内相对路径（add 必填）" })),
        today: Type.Optional(Type.String({ description: "brief / shift / stage 用：一般不填，工具用本机日期；填了必须是本机今天" })),
        lesson: Type.Optional(Type.String({ description: "brief 用：点名的课次 id（不填用默认那节）" })),
        end: Type.Optional(
          Type.String({ description: "shift 用：只给排期标记里已有 end= 的旧课；新排的主项课与带读（辅助）课都不设完结，不填" }),
        ),
        report: Type.Optional(Type.String({ description: "snapshot 用：暂存目录里的报告 JSON 相对路径" })),
        out: Type.Optional(
          Type.String({
            description: "snapshot 用：暂存目录里的 PNG 相对路径，wiki/courses/<slug>/snapshots/YYYY-MM-DD-NN.png",
          }),
        ),
        label: Type.Optional(
          Type.String({
            description:
              "commit 用：存档点（长会话中途保存）填「存档点」；课上记讲解偏好（「以后讲<科目>都…」，只改本科目页「讲解偏好」一节）填「偏好」；lecture-notes 写讲义时填「讲义」；收课不填。after-read 用：课后读的范围（如 §1.1–1.4，必填）",
          }),
        ),
        pages: Type.Optional(Type.String({ description: "after-read 用：课后读的页码（如 1–5、7–12，必填）" })),
        date: Type.Optional(
          Type.String({ description: "after-read 用：哪天读（YYYY-MM-DD，写今天，必填）" }),
        ),
      }),
      async execute(
        _toolCallId: string,
        params: {
          action: CloseAction;
          slug?: string | undefined;
          staging?: string | undefined;
          path?: string | undefined;
          today?: string | undefined;
          end?: string | undefined;
          label?: string | undefined;
          report?: string | undefined;
          out?: string | undefined;
          pages?: string | undefined;
          date?: string | undefined;
          lesson?: string | undefined;
        },
        _signal?: AbortSignal,
        _onUpdate?: unknown,
        ctx?: ExtensionToolContext,
      ): Promise<AgentToolResult<undefined>> {
        const vault = readVaultRoot(options.home);
        if (vault === null) {
          throw new Error("读不到库的位置（wiki.json 缺失或没有 root）；先选好库再收课。");
        }
        if (params.action === "stage" || params.action === "shift" || params.action === "brief") {
          const wrongToday = checkToday(params.today, localDate(clock()));
          if (wrongToday !== null) throw new Error(wrongToday);
        }
        const args = courseCloseArgs(params, vault, options.cwd);
        let lectureNote = "";
        if (
          params.action === "commit" &&
          params.staging !== undefined &&
          (params.label === undefined || params.label === "收课")
        ) {
          lectureNote = trySaveLectureRaw(params.staging, ctx, write);
        }
        const { ok, stdout, stderr, message } = await runScript(exec, options.repo, SCRIPT, args);
        // A failed check exits 1 with the problems JSON on stdout; stderr only
        // fills in when the script failed before printing anything.
        const text = (stdout || stderr || message) + lectureNote;
        return ok
          ? { content: [{ type: "text", text }], details: undefined }
          : { content: [{ type: "text", text }], details: undefined, isError: true };
      },
    });
  };
}
