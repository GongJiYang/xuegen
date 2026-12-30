// @vitest-environment node
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleDataRequest } from "./handler.js";

const hasJj = (() => {
  try {
    execFileSync("jj", ["--version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
})();

function touch(file: string, text: string): void {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
}

describe.skipIf(!hasJj)("course.finish / unfinish / recordStatus with real scripts", () => {
  let root: string;
  let home: string;
  let vault: string;
  let workspace: string;
  const originalHome = process.env.XUEGEN_HOME;
  const originalCwd = process.env.XUEGEN_DESKTOP_CWD;
  const originalJj = process.env.JJ_CONFIG;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "xuegen-finish-data-"));
    home = join(root, "home");
    vault = join(root, "vault");
    workspace = join(root, "ws");
    mkdirSync(home, { recursive: true });
    mkdirSync(workspace, { recursive: true });
    mkdirSync(join(vault, "wiki", "courses", "epp", "records"), { recursive: true });
    writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
    touch(join(vault, "wiki", "index.md"), "# 索引\n\n## Courses\n\n- [[courses/epp|离散数学]]\n");
    touch(join(vault, "wiki", "log.md"), "# 学习日志\n");
    const page = join(vault, "wiki", "courses", "epp.md");
    touch(
      page,
      [
        "<!-- xuegen:course-state -->",
        "",
        "# 离散数学学习计划",
        "",
        "## Key Facts",
        "",
        "- 当前周：W1 · 起步",
        "",
        "## 计划表（参考）",
        "",
        "<!-- xuegen:schedule:start rest=sun -->",
        "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
        "|---|---|---|---|---|",
        "| D10 | 2026-12-29 | 第 10 课 | — | — |",
        "| D11 | 2026-12-30 | 第 11 课 | — | — |",
        "<!-- xuegen:schedule:end -->",
        "",
        "## Learning Record",
        "",
      ].join("\n"),
    );
    chmodSync(page, 0o444);
    const config = join(root, "jj-config.toml");
    writeFileSync(config, 'user.name = "测试"\nuser.email = "test@example.com"\n');
    const env = { ...process.env, JJ_CONFIG: config };
    execFileSync("jj", ["git", "init"], { cwd: vault, env, stdio: "pipe" });
    execFileSync("jj", ["commit", "-m", "基线"], { cwd: vault, env, stdio: "pipe" });
    process.env.XUEGEN_HOME = home;
    process.env.XUEGEN_DESKTOP_CWD = workspace;
    process.env.JJ_CONFIG = config;
  });

  afterEach(() => {
    if (originalHome === undefined) delete process.env.XUEGEN_HOME;
    else process.env.XUEGEN_HOME = originalHome;
    if (originalCwd === undefined) delete process.env.XUEGEN_DESKTOP_CWD;
    else process.env.XUEGEN_DESKTOP_CWD = originalCwd;
    if (originalJj === undefined) delete process.env.JJ_CONFIG;
    else process.env.JJ_CONFIG = originalJj;
    try {
      execFileSync("chmod", ["-R", "u+rwX", root]);
    } catch {
      void 0;
    }
    rmSync(root, { recursive: true, force: true });
  });

  it("finishes, checks record status, and undoes the finish", async () => {
    const finished = await handleDataRequest({
      kind: "course.finish",
      slug: "epp",
      lesson: "D10",
      today: "2026-12-29",
      unanswered: true,
    });
    expect(finished.ok).toBe(true);
    if (!finished.ok) return;
    const result = finished.data as {
      slug: string;
      record: string;
      lesson: { id: string; content: string };
      done: boolean;
      next: { id: string; date: string } | null;
      existing: boolean;
      undoable: boolean;
    };
    expect(result.slug).toBe("epp");
    expect(result.record).toMatch(/^2026-12-29-\d{2}$/);
    expect(result.lesson).toEqual({ id: "D10", content: "第 10 课" });
    expect(result.done).toBe(true);
    expect(result.next).toEqual({ id: "D11", date: "2026-12-30" });
    expect(result.existing).toBe(false);
    expect(result.undoable).toBe(true);

    const status = await handleDataRequest({ kind: "course.recordStatus", slug: "epp", record: result.record });
    expect(status).toEqual({
      ok: true,
      data: {
        exists: true,
        pending: true,
        done: true,
        verified: false,
        left: null,
        summary: null,
        text: expect.stringContaining("完成：D10"),
        feedback: null,
      },
    });

    const undone = await handleDataRequest({ kind: "course.unfinish", slug: "epp", record: result.record });
    expect(undone).toEqual({
      ok: true,
      data: {
        restored: expect.arrayContaining(["wiki/courses/epp.md"]),
        removed: expect.arrayContaining([]),
        keptCards: [],
      },
    });

    const gone = await handleDataRequest({ kind: "course.recordStatus", slug: "epp", record: result.record });
    expect(gone).toEqual({
      ok: true,
      data: {
        exists: false,
        pending: false,
        done: false,
        verified: false,
        left: null,
        summary: null,
        text: null,
        feedback: null,
      },
    });
  });

  it("returns the script's rejection reason without the course-close prefix", async () => {
    const rejected = await handleDataRequest({
      kind: "course.finish",
      slug: "epp",
      lesson: "D99",
      today: "2026-12-29",
      unanswered: false,
    });
    expect(rejected.ok).toBe(false);

    const missing = await handleDataRequest({
      kind: "course.unfinish",
      slug: "epp",
      record: "2026-12-29-01",
    });
    expect(missing).toEqual({
      ok: false,
      code: "script-failed",
      error: "这条记录不在了，可能已经撤销过",
    });
  });
  it("finish 带 left 时只记学了一半不打勾；不带 left 才算学完打勾", async () => {
    const partial = await handleDataRequest({
      kind: "course.finish",
      slug: "epp",
      lesson: "D10",
      today: "2026-12-29",
      unanswered: false,
      left: "§5.1、§5.2",
      partial: true,
    });
    expect(partial.ok).toBe(true);
    if (!partial.ok) return;
    const partialData = partial.data as { record: string; done: boolean };
    expect(partialData.done).toBe(false);
    const partialText = readFileSync(join(vault, "wiki/courses/epp.md"), "utf8");
    expect(partialText).toContain("- 只学了一半：还没讲完 §5.1、§5.2");
    expect(partialText).not.toContain("完成：D10");
    const status = await handleDataRequest({
      kind: "course.recordStatus",
      slug: "epp",
      record: partialData.record,
    });
    expect(status.ok).toBe(true);
    if (status.ok) {
      expect((status.data as { done: boolean; text: string }).done).toBe(false);
      expect((status.data as { text: string }).text).toContain("只学了一半：还没讲完 §5.1、§5.2");
    }

    const done = await handleDataRequest({
      kind: "course.finish",
      slug: "epp",
      lesson: "D11",
      today: "2026-12-29",
      unanswered: false,
    });
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect((done.data as { done: boolean }).done).toBe(true);
    const doneText = readFileSync(join(vault, "wiki/courses/epp.md"), "utf8");
    expect(doneText).toContain("完成：D11");
  });
});
