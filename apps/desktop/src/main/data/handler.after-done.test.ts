// @vitest-environment node
// `course.afterDone` ticking a course page's `## 课后读` row through the plan
// staging transaction: temporary XUEGEN_HOME + vault + workspace, then the real
// handler, which runs the real skill scripts.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleDataRequest } from "./handler.js";

/** Write `text` to `file`, creating parent directories. */
function touch(file: string, text: string): void {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
}

describe("course.afterDone", () => {
  let home: string;
  let vault: string;
  let workspace: string;
  const originalHome = process.env.XUEGEN_HOME;
  const originalCwd = process.env.XUEGEN_DESKTOP_CWD;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "xuegen-after-done-home-"));
    vault = mkdtempSync(join(tmpdir(), "xuegen-after-done-vault-"));
    workspace = mkdtempSync(join(tmpdir(), "xuegen-after-done-ws-"));
    process.env.XUEGEN_HOME = home;
    process.env.XUEGEN_DESKTOP_CWD = workspace;
    mkdirSync(join(vault, "wiki"), { recursive: true });
    writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  });

  afterEach(() => {
    process.env.XUEGEN_HOME = originalHome;
    if (originalCwd === undefined) delete process.env.XUEGEN_DESKTOP_CWD;
    else process.env.XUEGEN_DESKTOP_CWD = originalCwd;
    rmSync(home, { recursive: true, force: true });
    rmSync(vault, { recursive: true, force: true });
    rmSync(workspace, { recursive: true, force: true });
  });

  it("course.afterDone ticks the course page's row 2, leaves the book page alone", async () => {
    // The course page links the book, so staging copies the book page too: the
    // write must still touch only the course page's `## 课后读` section.
    const coursePage = join(vault, "wiki", "courses", "demo.md");
    touch(
      coursePage,
      [
        "<!-- xuegen:course-state -->",
        "",
        "# Demo",
        "",
        "## Key Facts",
        "",
        "- 当前周：W1 · 起步",
        "",
        "## Next Session",
        "",
        "读 [[shelf/t|Epp]] §2.1。",
        "",
        "## 课后读",
        "",
        "- [ ] §1.1–1.4 · pp.1–5、7–12 · demo · 2026-11-10",
        "- [ ] §2.1–2.2 · pp.40–48 · demo · 2026-11-12",
        "",
        "## Learning Record",
        "",
        "### 2026-11-09-01",
        "",
        "- 记录。",
        "",
      ].join("\n"),
    );
    chmodSync(coursePage, 0o444);
    const bookPage = join(vault, "wiki", "shelf", "t.md");
    const book = [
      "---",
      "kind: book",
      "slot: planned",
      "order: 1",
      "status: reading",
      'title: "Epp"',
      'short: "Epp"',
      "started: 2026-11-09",
      "position: 0",
      "---",
      "",
      "# Epp",
      "",
      "## 课后读",
      "",
      "- [ ] §1.1–1.4 · pp.1–5、7–12 · demo · 2026-11-10",
      "",
      "## 读书记录",
      "",
    ].join("\n");
    touch(bookPage, book);
    touch(join(vault, "wiki", "index.md"), "# 索引\n\n## Courses\n\n- [[courses/demo|Demo]]\n");
    touch(join(vault, "wiki", "log.md"), "# 学习日志\n\n## 2026-11-09\n\n- 记录。\n");

    const result = await handleDataRequest({
      kind: "course.afterDone",
      course: "demo",
      index: 2,
      today: "2026-12-10",
    });
    expect(result).toEqual({
      ok: true,
      data: {
        course: "demo",
        index: 2,
        label: "§2.1–2.2",
        pages: "40–48",
        readOn: "2026-12-10",
      },
    });

    const text = readFileSync(coursePage, "utf8");
    const rows = text.split("\n").filter((line) => line.includes("· pp."));
    expect(rows).toEqual([
      "- [ ] §1.1–1.4 · pp.1–5、7–12 · demo · 2026-11-10",
      "- [x] §2.1–2.2 · pp.40–48 · demo · 2026-11-12 · 读于 2026-12-10",
    ]);
    expect(statSync(coursePage).mode & 0o777).toBe(0o444);
    // 书页原样：这次打勾不再写「## 课后读」或「## 读书记录」。
    expect(readFileSync(bookPage, "utf8")).toBe(book);
    // commitInternal 自己重画看板，不需要 handler 再跑两步。
    expect(statSync(join(vault, "wiki", "_generated", "courses.md")).isFile()).toBe(true);
  });

  it("course.afterDone reports the script's error when the index is out of range", async () => {
    touch(
      join(vault, "wiki", "courses", "demo.md"),
      [
        "<!-- xuegen:course-state -->",
        "",
        "# Demo",
        "",
        "## 课后读",
        "",
        "- [ ] §1.1–1.4 · pp.1–5 · demo · 2026-11-10",
        "",
      ].join("\n"),
    );
    touch(join(vault, "wiki", "index.md"), "# 索引\n");
    touch(join(vault, "wiki", "log.md"), "# 学习日志\n");

    const result = await handleDataRequest({
      kind: "course.afterDone",
      course: "demo",
      index: 9,
      today: "2026-12-10",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("没有第 9 条课后读");
  });
});
