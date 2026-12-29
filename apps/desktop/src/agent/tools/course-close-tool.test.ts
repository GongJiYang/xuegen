/**
 * `course_close`（`tools/course-close-tool.ts`）：参数拼装是纯函数，逐个动作测
 * argv；`execute` 只负责把脚本的 stdout 交回模型，所以它的测试注入一个假的
 * `execFile`（不 spawn 真进程、不依赖 `skills/`）。
 *
 * 退出码语义照 `skills/course/course-close.mjs`：`check` 失败时以非 0 退出，但
 * problems 的 JSON 仍在 stdout 上——这条是这里最要紧的断言（失败原因要能被模型
 * 读到，而不是只看到一句 "Command failed"）。
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import { localDate } from "../run-log-file.js";
import { canvasLectureRawMarkdown } from "../lecture-raw.js";
import {
  checkToday,
  courseCloseArgs,
  createCourseCloseExtension,
  type CloseAction,
  type CourseCloseFinishOptions,
  type RunExecFile,
  type WriteLectureFile,
} from "./course-close-tool.js";

const VAULT = "/vault";
const CWD = "/home/learning";

type Params = Parameters<typeof courseCloseArgs>[0];

/** The six actions with just enough parameters to be complete. */
const COMPLETE: Record<CloseAction, Params> = {
  stage: { action: "stage", slug: "discrete-math-epp" },
  add: {
    action: "add",
    staging: "/home/learning/.close/discrete-math-epp-1",
    path: "wiki/knowledge/concepts/x.md",
  },
  archive: { action: "archive", staging: "/home/learning/.close/discrete-math-epp-1" },
  check: { action: "check", staging: "/home/learning/.close/discrete-math-epp-1" },
  commit: { action: "commit", staging: "/home/learning/.close/discrete-math-epp-1" },
  abort: { action: "abort", staging: "/home/learning/.close/discrete-math-epp-1" },
  shift: { action: "shift", slug: "discrete-math-epp" },
  brief: { action: "brief", slug: "discrete-math-epp" },
  undo: { action: "undo", slug: "discrete-math-epp" },
  snapshot: {
    action: "snapshot",
    staging: "/home/learning/.close/discrete-math-epp-1",
    report: ".snapshot.json",
    out: "wiki/courses/discrete-math-epp/snapshots/2026-11-10-01.png",
  },
  "after-read": {
    action: "after-read",
    staging: "/home/learning/.close/discrete-math-epp-1",
    label: "§1.1–1.4",
    pages: "1–5、7–12",
    date: "2026-11-10",
  },
};

describe("courseCloseArgs — 一个动作一条 argv", () => {
  it("snapshot passes the staging, the report and the png (in that order), with --json", () => {
    expect(courseCloseArgs(COMPLETE.snapshot, VAULT, CWD)).toEqual([
      "snapshot",
      "/home/learning/.close/discrete-math-epp-1",
      ".snapshot.json",
      "wiki/courses/discrete-math-epp/snapshots/2026-11-10-01.png",
      "--json",
    ]);
  });

  it("stage passes the vault, the slug and --workspace, always with --json", () => {
    expect(courseCloseArgs(COMPLETE.stage, VAULT, CWD)).toEqual([
      "stage",
      VAULT,
      "discrete-math-epp",
      "--workspace",
      CWD,
      "--json",
    ]);
  });

  it("stage passes --today when today is given", () => {
    expect(
      courseCloseArgs({ action: "stage", slug: "discrete-math-epp", today: "2026-11-16" }, VAULT, CWD),
    ).toEqual([
      "stage",
      VAULT,
      "discrete-math-epp",
      "--workspace",
      CWD,
      "--today",
      "2026-11-16",
      "--json",
    ]);
  });

  it("archive passes the staging directory, always with --json", () => {
    expect(courseCloseArgs(COMPLETE.archive, VAULT, CWD)).toEqual([
      "archive",
      "/home/learning/.close/discrete-math-epp-1",
      "--json",
    ]);
  });

  it("add passes the staging directory and the in-vault relative path", () => {
    expect(courseCloseArgs(COMPLETE.add, VAULT, CWD)).toEqual([
      "add",
      "/home/learning/.close/discrete-math-epp-1",
      "wiki/knowledge/concepts/x.md",
      "--json",
    ]);
  });

  it("check passes the staging directory", () => {
    expect(courseCloseArgs(COMPLETE.check, VAULT, CWD)).toEqual([
      "check",
      "/home/learning/.close/discrete-math-epp-1",
      "--json",
    ]);
  });

  it("commit passes the staging directory", () => {
    expect(courseCloseArgs(COMPLETE.commit, VAULT, CWD)).toEqual([
      "commit",
      "/home/learning/.close/discrete-math-epp-1",
      "--json",
    ]);
  });

  it("commit passes --label 存档点 before --json", () => {
    expect(
      courseCloseArgs(
        { action: "commit", staging: "/home/learning/.close/discrete-math-epp-1", label: "存档点" },
        VAULT,
        CWD,
      ),
    ).toEqual(["commit", "/home/learning/.close/discrete-math-epp-1", "--label", "存档点", "--json"]);
  });

  it("commit passes --label 收课 before --json", () => {
    expect(
      courseCloseArgs(
        { action: "commit", staging: "/home/learning/.close/discrete-math-epp-1", label: "收课" },
        VAULT,
        CWD,
      ),
    ).toEqual(["commit", "/home/learning/.close/discrete-math-epp-1", "--label", "收课", "--json"]);
  });

  it("commit passes --label 偏好 before --json (teaching preference written in the lesson)", () => {
    expect(
      courseCloseArgs(
        { action: "commit", staging: "/home/learning/.close/discrete-math-epp-1", label: "偏好" },
        VAULT,
        CWD,
      ),
    ).toEqual(["commit", "/home/learning/.close/discrete-math-epp-1", "--label", "偏好", "--json"]);
  });

  it("commit passes --label 讲义 before --json (lecture-notes writing a lecture)", () => {
    expect(
      courseCloseArgs(
        { action: "commit", staging: "/home/learning/.close/discrete-math-epp-1", label: "讲义" },
        VAULT,
        CWD,
      ),
    ).toEqual(["commit", "/home/learning/.close/discrete-math-epp-1", "--label", "讲义", "--json"]);
  });

  it("label is ignored by actions other than commit", () => {
    expect(
      courseCloseArgs(
        { action: "check", staging: "/home/learning/.close/discrete-math-epp-1", label: "存档点" },
        VAULT,
        CWD,
      ),
    ).toEqual(["check", "/home/learning/.close/discrete-math-epp-1", "--json"]);
  });

  it("abort passes the staging directory", () => {
    expect(courseCloseArgs(COMPLETE.abort, VAULT, CWD)).toEqual([
      "abort",
      "/home/learning/.close/discrete-math-epp-1",
      "--json",
    ]);
  });

  it("undo passes the vault, the slug and --workspace", () => {
    expect(courseCloseArgs(COMPLETE.undo, VAULT, CWD)).toEqual([
      "undo",
      VAULT,
      "discrete-math-epp",
      "--workspace",
      CWD,
      "--json",
    ]);
  });

  it("shift passes only the slug when no dates are given", () => {
    expect(courseCloseArgs({ action: "shift", slug: "discrete-math-epp" }, VAULT, CWD)).toEqual([
      "shift",
      VAULT,
      "discrete-math-epp",
      "--workspace",
      CWD,
      "--json",
    ]);
  });

  it("shift passes --today when today is given", () => {
    expect(
      courseCloseArgs({ action: "shift", slug: "discrete-math-epp", today: "2026-11-10" }, VAULT, CWD),
    ).toEqual([
      "shift",
      VAULT,
      "discrete-math-epp",
      "--workspace",
      CWD,
      "--today",
      "2026-11-10",
      "--json",
    ]);
  });

  it("shift passes --today and --end in that order when both are given", () => {
    expect(
      courseCloseArgs(
        { action: "shift", slug: "discrete-math-epp", today: "2026-11-10", end: "2026-12-24" },
        VAULT,
        CWD,
      ),
    ).toEqual([
      "shift",
      VAULT,
      "discrete-math-epp",
      "--workspace",
      CWD,
      "--today",
      "2026-11-10",
      "--end",
      "2026-12-24",
      "--json",
    ]);
  });

  it("brief passes only the slug when no lesson is given", () => {
    expect(courseCloseArgs({ action: "brief", slug: "discrete-math-epp" }, VAULT, CWD)).toEqual([
      "brief",
      VAULT,
      "discrete-math-epp",
      "--workspace",
      CWD,
      "--json",
    ]);
  });

  it("brief passes --today and --lesson before --json", () => {
    expect(
      courseCloseArgs(
        { action: "brief", slug: "discrete-math-epp", today: "2026-11-10", lesson: "D3" },
        VAULT,
        CWD,
      ),
    ).toEqual([
      "brief",
      VAULT,
      "discrete-math-epp",
      "--workspace",
      CWD,
      "--today",
      "2026-11-10",
      "--lesson",
      "D3",
      "--json",
    ]);
  });

  it("after-read passes the staging plus --label --pages --date, with --json", () => {
    expect(courseCloseArgs(COMPLETE["after-read"], VAULT, CWD)).toEqual([
      "after-read",
      "/home/learning/.close/discrete-math-epp-1",
      "--label",
      "§1.1–1.4",
      "--pages",
      "1–5、7–12",
      "--date",
      "2026-11-10",
      "--json",
    ]);
  });

  it("commit still rejects a label outside 收课/存档点/偏好/讲义", () => {
    expect(() =>
      courseCloseArgs({ action: "commit", staging: "/s", label: "随便" }, VAULT, CWD),
    ).toThrow(/label 只能是 收课、存档点、偏好 或 讲义/);
  });

  it("throws a Chinese error naming the missing field", () => {
    const cases: [Params, RegExp][] = [
      [{ action: "stage" }, /stage 缺少 slug/],
      [{ action: "undo" }, /undo 缺少 slug/],
      [{ action: "add" }, /add 缺少 staging/],
      [{ action: "add", staging: "/home/learning/.close/discrete-math-epp-1" }, /add 缺少 path/],
      [{ action: "archive" }, /archive 缺少 staging/],
      [{ action: "check" }, /check 缺少 staging/],
      [{ action: "commit" }, /commit 缺少 staging/],
      [{ action: "abort" }, /abort 缺少 staging/],
      [{ action: "shift" }, /shift 缺少 slug/],
      [{ action: "brief" }, /brief 缺少 slug/],
      [{ action: "snapshot" }, /snapshot 缺少 staging/],
      [{ action: "snapshot", staging: "/s" }, /snapshot 缺少 report/],
      [{ action: "snapshot", staging: "/s", report: ".snapshot.json" }, /snapshot 缺少 out/],
      [{ action: "after-read" }, /after-read 缺少 staging/],
      [{ action: "after-read", staging: "/s" }, /after-read 缺少 label/],
      [{ action: "after-read", staging: "/s", label: "§1.1" }, /after-read 缺少 pages/],
      [{ action: "after-read", staging: "/s", label: "§1.1", pages: "1–5" }, /after-read 缺少 date/],
    ];
    for (const [params, expected] of cases) {
      expect(() => courseCloseArgs(params, VAULT, CWD), params.action).toThrow(expected);
    }
  });
});

/** A fake `execFile` that records its call and replays one canned outcome. */
function fakeExec(outcome: {
  error?: Error | null;
  stdout?: string;
  stderr?: string;
}): RunExecFile & { calls: { file: string; args: readonly string[]; env: NodeJS.ProcessEnv | undefined }[] } {
  const calls: { file: string; args: readonly string[]; env: NodeJS.ProcessEnv | undefined }[] = [];
  const run: RunExecFile = (file, args, options, callback) => {
    calls.push({ file, args, env: options.env });
    callback(outcome.error ?? null, outcome.stdout ?? "", outcome.stderr ?? "");
  };
  return Object.assign(run, { calls });
}

/** A temp `<home>` holding a `wiki.json` that names `VAULT`. */
function homeWithVault(vault: string | null): string {
  const home = mkdtempSync(join(tmpdir(), "xuegen-close-tool-"));
  if (vault !== null) writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  return home;
}

interface CapturedTool {
  description?: string;
  parameters?: { properties?: Record<string, { anyOf?: { const?: unknown }[]; description?: string }> };
  execute(
    toolCallId: string,
    params: Params,
    signal?: AbortSignal,
    onUpdate?: undefined,
    ctx?: unknown,
  ): Promise<AgentToolResult<undefined>>;
}

/** Build the extension with a fake exec and capture the registered tool. */
async function tool(
  exec: RunExecFile,
  home: string,
  repo = "/repo",
  writeFile?: WriteLectureFile,
  now?: () => Date,
): Promise<CapturedTool> {
  let captured: CapturedTool | null = null;
  const factory = createCourseCloseExtension({
    repo,
    home,
    cwd: CWD,
    ...(writeFile ? { writeFile } : {}),
    ...(now ? { now } : {}),
    execFile: exec,
  });
  // The factory awaits `typebox` before registering, so it must be awaited.
  await factory({
    registerTool(definition: unknown) {
      captured = definition as CapturedTool;
    },
    on() {
      return () => {};
    },
  } as unknown as Parameters<typeof factory>[0]);
  if (captured === null) throw new Error("course_close was not registered");
  return captured;
}

describe("course_close — 工具 schema", () => {
  it("label 说明同时覆盖 commit（收课/存档点/偏好）与 after-read（课后读的范围）", async () => {
    const home = homeWithVault(VAULT);
    try {
      const registered = await tool(fakeExec({ stdout: "{}" }), home);
      const properties = registered.parameters?.properties ?? {};
      const label = properties.label;
      // label 是自由文本（after-read 的「范围」不是固定枚举），commit 的三个值改由
      // args 拼装时校验。说明文字要说清两种用途。
      expect(label?.description).toContain("偏好");
      expect(label?.description).toContain("讲解偏好");
      expect(label?.description).toContain("课后读");
      expect(properties.pages?.description).toContain("after-read");
      expect(properties.date?.description).toContain("after-read");
      expect(properties.today?.description).toBe(
        "brief / shift / stage 用：一般不填，工具用本机日期；填了必须是本机今天",
      );
      expect(properties.lesson?.description).toContain("brief");
      expect(registered.description).toContain(
        "学习设定开了课后读时，收课时只写今天实际讲到的页，日期今天，调一次 after-read",
      );
      expect(registered.description).toContain("开课取信息，只读");
      expect(registered.description).toContain("只在用户明确说要把没学的往后推时用");
      expect(properties.action?.description).toContain(
        "学习设定开了课后读时，收课时只写今天实际讲到的页，日期今天，调一次 after-read",
      );
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe("course_close — commit 收课时存原文 (#414)", () => {
  /** A temp staging directory whose manifest names the course. */
  function stagingWithManifest(slug = "discrete-math-epp"): string {
    const staging = mkdtempSync(join(tmpdir(), "xuegen-lecture-raw-"));
    writeFileSync(join(staging, "manifest.json"), JSON.stringify({ slug }), "utf8");
    return staging;
  }

  /** The bits of `ExtensionToolContext` `saveLectureRaw` reads. */
  function fakeContext(): unknown {
    const entries = [
      { type: "message", message: { role: "user", content: "今天学什么" } },
      { type: "message", message: { role: "assistant", content: [{ type: "text", text: "学 D6。" }] } },
    ];
    return { sessionManager: { getBranch: () => entries, getSessionId: () => "0123456789abcdef" } };
  }

  function recorder(): { writes: { path: string; text: string }[]; writeFile: WriteLectureFile } {
    const writes: { path: string; text: string }[] = [];
    return {
      writes,
      writeFile: (path, text) => {
        writes.push({ path, text });
      },
    };
  }

  it("commit 不填 label 时写一个原文文件，路径带今天与会话 id 前 8 位", async () => {
    const home = homeWithVault(VAULT);
    const staging = stagingWithManifest();
    try {
      const { writes, writeFile } = recorder();
      const result = await (
        await tool(fakeExec({ stdout: "{}" }), home, "/repo", writeFile)
      ).execute("1", { action: "commit", staging }, undefined, undefined, fakeContext());
      expect(result.isError).toBeUndefined();
      expect(writes).toHaveLength(1);
      const expected = join(
        staging,
        "wiki",
        "courses",
        "discrete-math-epp",
        "lectures",
        "raw",
        `${localDate(new Date())}-01234567.md`,
      );
      expect(writes[0]?.path).toBe(expected);
      expect(writes[0]?.text).toContain("## 你\n\n今天学什么");
      expect(writes[0]?.text).toContain("## 学根\n\n学 D6。");
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(staging, { recursive: true, force: true });
    }
  });

  it("commit 带「收课」也写原文", async () => {
    const home = homeWithVault(VAULT);
    const staging = stagingWithManifest();
    try {
      const { writes, writeFile } = recorder();
      await (await tool(fakeExec({ stdout: "{}" }), home, "/repo", writeFile)).execute(
        "2",
        { action: "commit", staging, label: "收课" },
        undefined,
        undefined,
        fakeContext(),
      );
      expect(writes).toHaveLength(1);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(staging, { recursive: true, force: true });
    }
  });

  it("存档点、偏好、讲义与 check 都不写原文", async () => {
    const home = homeWithVault(VAULT);
    const staging = stagingWithManifest();
    try {
      for (const params of [
        { action: "commit" as const, staging, label: "存档点" },
        { action: "commit" as const, staging, label: "偏好" },
        { action: "commit" as const, staging, label: "讲义" },
        { action: "check" as const, staging },
      ]) {
        const { writes, writeFile } = recorder();
        await (await tool(fakeExec({ stdout: "{}" }), home, "/repo", writeFile)).execute(
          "3",
          params,
          undefined,
          undefined,
          fakeContext(),
        );
        expect(writes, params.action).toHaveLength(0);
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(staging, { recursive: true, force: true });
    }
  });

  it("写原文失败时结果带「原文没存上」，脚本照常跑", async () => {
    const home = homeWithVault(VAULT);
    const staging = stagingWithManifest();
    try {
      const exec = fakeExec({ stdout: '{"ok":true}' });
      const failWrite: WriteLectureFile = () => {
        throw new Error("磁盘满了");
      };
      const result = await (await tool(exec, home, "/repo", failWrite)).execute(
        "4",
        { action: "commit", staging },
        undefined,
        undefined,
        fakeContext(),
      );
      expect(result.isError).toBeUndefined();
      expect(result.content[0]).toEqual({ type: "text", text: '{"ok":true}\n（原文没存上：磁盘满了）' });
      expect(exec.calls).toHaveLength(1);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(staging, { recursive: true, force: true });
    }
  });
});

describe("checkToday — shift / stage 的 today 只能是本机今天", () => {
  it("undefined 与空串都交给工具用本机日期", () => {
    expect(checkToday(undefined, "2026-12-16")).toBeNull();
    expect(checkToday("", "2026-12-16")).toBeNull();
  });

  it("等于本机今天时通过", () => {
    expect(checkToday("2026-12-16", "2026-12-16")).toBeNull();
  });

  it("其他日期返回明确的错误话术", () => {
    expect(checkToday("2026-11-17", "2026-12-16")).toBe(
      "today 写成了 2026-11-17，本机今天是 2026-12-16。不要填 today，工具会用本机日期。",
    );
  });
});

describe("course_close — brief / shift / stage 拒绝不是本机今天的 today", () => {
  const NOW = () => new Date(2026, 11, 16, 12, 0, 0);

  it("shift 猜错 today 时不跑脚本，直接报工具错误", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ stdout: "{}" });
      const registered = await tool(exec, home, "/repo", undefined, NOW);
      await expect(
        registered.execute("1", { action: "shift", slug: "discrete-math-epp", today: "2026-11-17" }),
      ).rejects.toThrow(
        "today 写成了 2026-11-17，本机今天是 2026-12-16。不要填 today，工具会用本机日期。",
      );
      expect(exec.calls).toHaveLength(0);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("brief 猜错 today 时不跑脚本，直接报工具错误", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ stdout: "{}" });
      const registered = await tool(exec, home, "/repo", undefined, NOW);
      await expect(
        registered.execute("1b", { action: "brief", slug: "discrete-math-epp", today: "2026-11-17" }),
      ).rejects.toThrow(
        "today 写成了 2026-11-17，本机今天是 2026-12-16。不要填 today，工具会用本机日期。",
      );
      expect(exec.calls).toHaveLength(0);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("stage 猜错 today 时不跑脚本，直接报工具错误", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ stdout: "{}" });
      const registered = await tool(exec, home, "/repo", undefined, NOW);
      await expect(
        registered.execute("2", { action: "stage", slug: "discrete-math-epp", today: "2026-11-17" }),
      ).rejects.toThrow(
        "today 写成了 2026-11-17，本机今天是 2026-12-16。不要填 today，工具会用本机日期。",
      );
      expect(exec.calls).toHaveLength(0);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("today 等于本机今天时照常跑脚本", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ stdout: "{}" });
      const registered = await tool(exec, home, "/repo", undefined, NOW);
      const result = await registered.execute("3", {
        action: "shift",
        slug: "discrete-math-epp",
        today: "2026-12-16",
      });
      expect(result.isError).toBeUndefined();
      expect(exec.calls).toHaveLength(1);
      expect(exec.calls[0]?.args).toContain("2026-12-16");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("不填 today 时照常跑脚本", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ stdout: "{}" });
      const registered = await tool(exec, home, "/repo", undefined, NOW);
      const result = await registered.execute("4", COMPLETE.stage);
      expect(result.isError).toBeUndefined();
      expect(exec.calls).toHaveLength(1);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("其他 action 不受 today 检查影响", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ stdout: "{}" });
      const registered = await tool(exec, home, "/repo", undefined, NOW);
      const result = await registered.execute("5", { ...COMPLETE.check, today: "2026-11-17" });
      expect(result.isError).toBeUndefined();
      expect(exec.calls).toHaveLength(1);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe("course_close — execute 把脚本输出交回模型", () => {
  it("returns stdout as an ordinary result when the script exits 0", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ stdout: '{"ok":true,"staging":"/home/learning/.close/x-1"}\n' });
      const result = await (await tool(exec, home)).execute("1", COMPLETE.stage);
      expect(result.isError).toBeUndefined();
      expect(result.content[0]).toEqual({
        type: "text",
        text: '{"ok":true,"staging":"/home/learning/.close/x-1"}\n',
      });
      // 脚本用应用自己的 Node 跑（与 main/data/scripts.ts 同一模式），路径取自 repo。
      const [call] = exec.calls;
      expect(call?.file).toBe(process.execPath);
      expect(call?.args[0]).toBe("/repo/skills/course/course-close.mjs");
      expect(call?.args.slice(1)).toEqual(courseCloseArgs(COMPLETE.stage, VAULT, CWD));
      expect(call?.env?.ELECTRON_RUN_AS_NODE).toBe("1");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("keeps a failed check's problems (stdout) and marks the result as an error", async () => {
    const home = homeWithVault(VAULT);
    try {
      const problems = '{"ok":false,"problems":[{"code":"missing-link","page":"wiki/knowledge/concepts/x.md"}]}';
      const exec = fakeExec({
        error: new Error("Command failed: exit code 1"),
        stdout: problems,
        stderr: "noise",
      });
      const result = await (await tool(exec, home)).execute("2", COMPLETE.check);
      expect(result.isError).toBe(true);
      // stdout 优先：check 的 problems 就是模型要读的失败原因。
      expect(result.content[0]).toEqual({ type: "text", text: problems });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("falls back to stderr, then the error message, when nothing was printed", async () => {
    const home = homeWithVault(VAULT);
    try {
      const withStderr = await (
        await tool(fakeExec({ error: new Error("boom"), stderr: "脚本崩了\n" }), home)
      ).execute("3", COMPLETE.commit);
      expect(withStderr.isError).toBe(true);
      expect(withStderr.content[0]).toEqual({ type: "text", text: "脚本崩了\n" });

      const bare = await (
        await tool(fakeExec({ error: new Error("boom") }), home)
      ).execute("4", COMPLETE.abort);
      expect(bare.isError).toBe(true);
      expect(bare.content[0]).toEqual({ type: "text", text: "boom" });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("refuses to run without a configured vault", async () => {
    const home = homeWithVault(null);
    try {
      const exec = fakeExec({ stdout: "{}" });
      await expect((await tool(exec, home)).execute("5", COMPLETE.stage)).rejects.toThrow(/wiki\.json/);
      expect(exec.calls).toHaveLength(0);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

async function finishTool(
  exec: RunExecFile,
  home: string,
  finish: CourseCloseFinishOptions,
  writeFile?: WriteLectureFile,
): Promise<CapturedTool> {
  let captured: CapturedTool | null = null;
  const factory = createCourseCloseExtension({
    repo: "/repo",
    home,
    cwd: CWD,
    finish,
    ...(writeFile ? { writeFile } : {}),
    execFile: exec,
  });
  await factory({
    registerTool(definition: unknown) {
      captured = definition as CapturedTool;
    },
    on() {
      return () => {};
    },
  } as unknown as Parameters<typeof factory>[0]);
  if (captured === null) throw new Error("course_close was not registered");
  return captured;
}

describe("course_close — 后台补写模式", () => {
  const FINISH: CourseCloseFinishOptions = {
    slug: "discrete-math-epp",
    record: "2026-12-29-01",
    lectureText: "## 材料\n\n只讲了一件事。\n",
  };

  it("stage 加上 --record，并用课程自己的 slug 和点文件标记暂存", async () => {
    const home = homeWithVault(VAULT);
    const staging = mkdtempSync(join(tmpdir(), "xuegen-finish-stage-"));
    try {
      const exec = fakeExec({ stdout: JSON.stringify({ staging, brief: {} }) });
      const writes: { path: string; text: string }[] = [];
      const writeFile: WriteLectureFile = (path, text) => {
        writes.push({ path, text });
      };
      const registered = await finishTool(exec, home, FINISH, writeFile);
      const result = await registered.execute("1", { action: "stage" });
      expect(result.isError).toBeUndefined();
      expect(exec.calls[0]?.args.slice(1)).toEqual(
        courseCloseArgs(
          { action: "stage", slug: FINISH.slug, record: FINISH.record },
          VAULT,
          CWD,
        ),
      );
      expect(writes).toEqual([{ path: join(staging, ".canvas-finish"), text: FINISH.record }]);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(staging, { recursive: true, force: true });
    }
  });

  it("stage 不允许写别的课", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ stdout: JSON.stringify({ staging: "/tmp/x", brief: {} }) });
      const registered = await finishTool(exec, home, FINISH);
      for (const slug of ["ctm", "epp"]) {
        await expect(registered.execute("1", { action: "stage", slug })).rejects.toThrow(/只能写这门课/);
      }
      expect(exec.calls).toHaveLength(0);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("undo、shift、brief 和别的 commit label 直接拒绝", async () => {
    const home = homeWithVault(VAULT);
    try {
      const exec = fakeExec({ stdout: "{}" });
      const registered = await finishTool(exec, home, FINISH);
      for (const params of [
        { action: "undo" as const, slug: FINISH.slug },
        { action: "shift" as const, slug: FINISH.slug },
        { action: "brief" as const, slug: FINISH.slug },
      ]) {
        await expect(registered.execute("1", params)).rejects.toThrow(/补写时不能用/);
      }
      for (const label of ["存档点", "偏好", "讲义"]) {
        await expect(
          registered.execute("2", { action: "commit", staging: "/s", label }),
        ).rejects.toThrow(/补写时 commit 只能不带 label 或写「收课」/);
      }
      expect(exec.calls).toHaveLength(0);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("commit 用材料拼的原文，路径用记录编号里的日期和末两位，不看后台对话", async () => {
    const home = homeWithVault(VAULT);
    const staging = mkdtempSync(join(tmpdir(), "xuegen-finish-raw-"));
    try {
      const exec = fakeExec({ stdout: "{}" });
      const writes: { path: string; text: string }[] = [];
      const writeFile: WriteLectureFile = (path, text) => {
        writes.push({ path, text });
      };
      const registered = await finishTool(exec, home, FINISH, writeFile);
      const ctx = {
        sessionManager: {
          getBranch: () => [
            { type: "message", message: { role: "user", content: "后台对话" } },
            { type: "message", message: { role: "assistant", content: [{ type: "text", text: "学 D6。" }] } },
          ],
          getSessionId: () => "bg-session",
        },
      };
      const result = await registered.execute(
        "1",
        { action: "commit", staging },
        undefined,
        undefined,
        ctx as never,
      );
      expect(result.isError).toBeUndefined();
      const expectedPath = join(
        staging,
        "wiki",
        "courses",
        FINISH.slug,
        "lectures",
        "raw",
        "2026-12-29-01.md",
      );
      expect(writes).toEqual([
        {
          path: expectedPath,
          text: canvasLectureRawMarkdown({
            slug: FINISH.slug,
            date: "2026-12-29",
            id: "01",
            body: FINISH.lectureText,
          }),
        },
      ]);
      expect(writes[0]?.text).toContain("只讲了一件事");
      expect(writes[0]?.text).not.toContain("后台对话");
      expect(writes[0]?.text).not.toContain("学 D6");
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(staging, { recursive: true, force: true });
    }
  });

  it("commit 带「收课」照样写原文；存档点、偏好、讲义不写", async () => {
    const home = homeWithVault(VAULT);
    const staging = mkdtempSync(join(tmpdir(), "xuegen-finish-raw2-"));
    try {
      const exec = fakeExec({ stdout: "{}" });
      const writes: { path: string; text: string }[] = [];
      const writeFile: WriteLectureFile = (path, text) => {
        writes.push({ path, text });
      };
      const registered = await finishTool(exec, home, FINISH, writeFile);
      await registered.execute("1", { action: "commit", staging, label: "收课" });
      expect(writes).toHaveLength(1);
      writes.length = 0;
      for (const label of ["存档点", "偏好", "讲义"]) {
        await expect(
          registered.execute("2", { action: "commit", staging, label }),
        ).rejects.toThrow(/补写时/);
      }
      expect(writes).toHaveLength(0);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(staging, { recursive: true, force: true });
    }
  });
});
