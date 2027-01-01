// @vitest-environment node
// Exercises the data channel end to end by pointing XUEGEN_HOME at a temporary
// wiki.json and vault, then invoking the same handler the IPC layer calls.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleDataRequest } from "./handler.js";
import { withToday } from "./scripts.js";

const hasJj = (() => {
  try {
    execFileSync("jj", ["--version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
})();

describe("withToday", () => {
  it("appends --today for a pinned day", () => {
    expect(withToday(["stats", "/v", "--json"], "2026-11-12")).toEqual([
      "stats",
      "/v",
      "--json",
      "--today",
      "2026-11-12",
    ]);
  });

  it("leaves the args untouched when no day is given", () => {
    const args = ["stats", "/v", "--json"];
    expect(withToday(args, null)).toBe(args);
  });
});

function touch(file: string, text: string): void {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
}

/** Today as `YYYY-MM-DD` in the local zone, matching the script's own default. */
function localDate(): string {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

describe("handleDataRequest", () => {
  let home: string;
  let vault: string;
  const originalHome = process.env.XUEGEN_HOME;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "xuegen-data-home-"));
    vault = mkdtempSync(join(tmpdir(), "xuegen-data-vault-"));
    process.env.XUEGEN_HOME = home;
    mkdirSync(join(vault, "wiki"), { recursive: true });
    writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");

    // One course with a state marker, so courses.list has something to return.
    touch(
      join(vault, "wiki", "courses", "demo.md"),
      [
        "<!-- xuegen:course-state -->",
        "",
        "# Demo",
        "",
        "## Key Facts",
        "",
        "- 当前周：W1 · 起步",
        "",
        "## This Week",
        "",
        "W1 · 起步",
        "",
        "- [ ] 任务一",
        "",
        "## Learning Record",
        "",
        "### 2026-10-21-01",
        "",
        "- 记录。",
      ].join("\n"),
    );
  });

  afterEach(() => {
    process.env.XUEGEN_HOME = originalHome;
    rmSync(home, { recursive: true, force: true });
    rmSync(vault, { recursive: true, force: true });
  });

  it("courses.list returns the parsed course", async () => {
    const result = await handleDataRequest({ kind: "courses.list" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { slug: string; title: string }[];
      expect(data).toHaveLength(1);
      expect(data[0]?.slug).toBe("demo");
      expect(data[0]?.title).toBe("Demo");
    }
  });

  it("sessions.trash / trashList / restore 经数据通道往返", async () => {
    const dir = join(home, "sessions", "-tmp-x--");
    const file = join(dir, "2026-12-01T09-00-00-000Z_a.jsonl");
    const body = { type: "message", message: { role: "user", content: "我的会话" } };
    touch(file, `${JSON.stringify(body)}\n`);

    const trashed = await handleDataRequest({ kind: "sessions.trash", file });
    expect(trashed.ok).toBe(true);
    if (!trashed.ok) return;
    const trashedFile = (trashed.data as { file: string }).file;
    expect(existsSync(file)).toBe(false);

    const listed = await handleDataRequest({ kind: "sessions.trashList", current: file });
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      const entries = listed.data as { file: string; title: string; daysLeft: number }[];
      expect(entries.map((entry) => entry.file)).toEqual([trashedFile]);
      expect(entries[0]?.title).toBe("我的会话");
      expect(entries[0]?.daysLeft).toBe(30);
    }

    const rejected = await handleDataRequest({ kind: "sessions.trash", file: join(home, "notes.jsonl") });
    expect(rejected).toEqual({ ok: false, code: "invalid-request", error: "这个会话文件不在可回收的位置。" });

    const restored = await handleDataRequest({ kind: "sessions.restore", file: trashedFile });
    expect(restored.ok).toBe(true);
    if (restored.ok) expect((restored.data as { file: string }).file).toBe(file);
    expect(existsSync(file)).toBe(true);
  });

  it("terms.list returns the concept links stored in course records", async () => {
    touch(
      join(vault, "wiki", "courses", "demo.md"),
      [
        "<!-- xuegen:course-state -->",
        "",
        "# Demo",
        "",
        "## Learning Record",
        "",
        "### 2026-10-21-01（收课：D1 · 第一章）",
        "",
        "完成：D1",
        "",
        "- 存库：新建 1 个概念页 [[knowledge/concepts/demo/010-alpha|甲页]]",
        "",
      ].join("\n"),
    );
    touch(
      join(vault, "wiki", "knowledge", "concepts", "demo", "010-alpha.md"),
      ["# 甲概念", "", "## Definition", "", "甲的定义。", ""].join("\n"),
    );
    const result = await handleDataRequest({ kind: "terms.list", since: "2026-10-01" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toEqual([
        {
          course: "demo",
          courseTitle: "Demo",
          date: "2026-10-21",
          lesson: "D1",
          terms: [
            {
              title: "甲页",
              path: join(vault, "wiki", "knowledge", "concepts", "demo", "010-alpha.md"),
              definition: "甲的定义",
              exists: true,
            },
          ],
        },
      ]);
    }
    // A later --since proves the flag reaches the script: the group is filtered out.
    const later = await handleDataRequest({ kind: "terms.list", since: "2026-11-01" });
    expect(later).toEqual({ ok: true, data: [] });
  });

  it("terms.list returns vault-missing when wiki.json is absent", async () => {
    rmSync(join(home, "wiki.json"));
    const result = await handleDataRequest({ kind: "terms.list" });
    expect(result).toEqual({
      ok: false,
      code: "vault-missing",
      error: expect.stringContaining("未配置知识库"),
    });
  });

  it("domain.subjects and domain.glossary serve the subject glossary", async () => {
    touch(
      join(vault, "wiki", "subjects", "demo.md"),
      ["# 演示科目", "", "## 领域小结", "", "学过甲。", ""].join("\n"),
    );
    touch(
      join(vault, "wiki", "knowledge", "concepts", "demo", "010-alpha.md"),
      [
        "# 演示：甲概念",
        "",
        "## Definition",
        "",
        "甲的定义。",
        "",
        "正文带 **乙词**（beta term）。",
        "",
      ].join("\n"),
    );
    touch(
      join(vault, "wiki", "courses", "demo.md"),
      [
        "<!-- xuegen:course-state -->",
        "",
        "# Demo",
        "",
        "## Learning Record",
        "",
        "### 2026-10-21-01（收课：D1 · 第一章）",
        "",
        "完成：D1",
        "",
        "- 存库：[[knowledge/concepts/demo/010-alpha|甲页]]",
        "",
      ].join("\n"),
    );
    const subjects = await handleDataRequest({ kind: "domain.subjects" });
    expect(subjects).toEqual({
      ok: true,
      data: [
        {
          id: "demo",
          title: "演示科目",
          pages: 1,
          terms: 2,
          hasSummary: true,
          latest: { label: "Demo D1", date: "2026-10-21", pages: 1 },
          courses: [],
          former: [],
        },
      ],
    });
    const glossary = await handleDataRequest({ kind: "domain.glossary", subject: "demo" });
    expect(glossary).toEqual({
      ok: true,
      data: {
        subject: "demo",
        title: "演示科目",
        summary: "学过甲。",
        groups: [
          {
            label: "Demo D1",
            course: "demo",
            lesson: "D1",
            date: "2026-10-21",
            terms: [
              {
                term: "甲概念",
                en: null,
                path: join(vault, "wiki", "knowledge", "concepts", "demo", "010-alpha.md"),
                page: "演示：甲概念",
                kind: "page",
                definition: "甲的定义",
              },
              {
                term: "乙词",
                en: "beta term",
                path: join(vault, "wiki", "knowledge", "concepts", "demo", "010-alpha.md"),
                page: "演示：甲概念",
                kind: "term",
                definition: null,
              },
            ],
          },
        ],
        other: [],
      },
    });
  });

  it("domain.subjects and domain.glossary return vault-missing when wiki.json is absent", async () => {
    rmSync(join(home, "wiki.json"));
    const missing = {
      ok: false,
      code: "vault-missing",
      error: expect.stringContaining("未配置知识库"),
    };
    expect(await handleDataRequest({ kind: "domain.subjects" })).toEqual(missing);
    expect(await handleDataRequest({ kind: "domain.glossary", subject: "demo" })).toEqual(missing);
  });

  it("calendar.month aggregates the course record", async () => {
    const result = await handleDataRequest({ kind: "calendar.month", month: "2026-10" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { days: Record<string, { records: unknown[] }> };
      expect(data.days["2026-10-21"]?.records).toHaveLength(1);
    }
  });

  it("calendar.write then calendar.month round-trips the note", async () => {
    const write = await handleDataRequest({ kind: "calendar.write", date: "2026-10-22", text: "记一笔" });
    expect(write.ok).toBe(true);
    const month = await handleDataRequest({ kind: "calendar.month", month: "2026-10" });
    if (month.ok) {
      const data = month.data as { days: Record<string, { note: string | null }> };
      expect(data.days["2026-10-22"]?.note).toBe("记一笔");
    }
  });

  it("cycle.day and cycle.month read the cycle page", async () => {
    touch(
      join(vault, "wiki", "cycles", "c1.md"),
      [
        "---",
        "cycle: C1",
        "start: 2026-11-06",
        "end: 2026-12-24",
        "---",
        "",
        "## Weekly Template",
        "",
        "| 星期 | 类型 | 课程 |",
        "|---|---|---|",
        "| 周一 | 深度 | [[subjects/demo\\|Demo]] |",
        "| 周二 | 深度 | [[subjects/demo\\|Demo]] |",
        "| 周三 | 深度 | [[subjects/demo\\|Demo]] |",
        "| 周四 | 深度 | [[subjects/demo\\|Demo]] |",
        "| 周五 | 整合 | — |",
        "| 周六 | 低强度 | — |",
        "| 周日 | 休息 | — |",
        "",
      ].join("\n"),
    );
    touch(
      join(vault, "wiki", "subjects", "demo.md"),
      ["# Demo 科目", "", "## Courses", "- [[courses/demo]] - Demo", ""].join("\n"),
    );
    const day = await handleDataRequest({ kind: "cycle.day", date: "2026-11-09" });
    expect(day.ok).toBe(true);
    if (day.ok) {
      expect(day.data).toMatchObject({
        cycle: "C1",
        week: 1,
        type: "深度",
        subject: "demo",
        course: null,
        lessons: [],
        overdue: [],
      });
    }
    const month = await handleDataRequest({ kind: "cycle.month", month: "2026-11" });
    expect(month.ok).toBe(true);
    if (month.ok) {
      const data = month.data as { days: Record<string, { type: string }> };
      expect(data.days["2026-11-06"]?.type).toBe("整合");
      expect(data.days["2026-11-05"]).toBeUndefined();
    }
    const overview = await handleDataRequest({ kind: "cycle.overview", date: "2026-11-09" });
    expect(overview.ok).toBe(true);
    if (overview.ok) expect(overview.data).toMatchObject({ route: null, cycle: { cycle: "C1" } });
  });

  it("courses.list 的本周按课程所属周期的周算，与 cycle.day 同一个周期起点", async () => {
    const originalToday = process.env.XUEGEN_TODAY;
    process.env.XUEGEN_TODAY = "2026-12-15";
    try {
      touch(
        join(vault, "wiki", "cycles", "c9.md"),
        [
          "---",
          "cycle: C9",
          "start: 2026-11-06",
          "end: 2026-12-24",
          "---",
          "",
          "## Weekly Template",
          "",
          "| 星期 | 类型 | 课程 |",
          "|---|---|---|",
          "| 周一 | 深度 | [[subjects/demo\\|Demo]] |",
          "| 周二 | 深度 | [[subjects/demo\\|Demo]] |",
          "| 周三 | 深度 | [[subjects/demo\\|Demo]] |",
          "| 周四 | 低强度 | — |",
          "| 周五 | 整合 | — |",
          "| 周六 | 低强度 | — |",
          "| 周日 | 休息 | — |",
          "",
        ].join("\n"),
      );
      touch(
        join(vault, "wiki", "subjects", "demo.md"),
        ["# Demo 科目", "", "## Courses", "- [[courses/demo]] - Demo", ""].join("\n"),
      );
      touch(
        join(vault, "wiki", "courses", "demo.md"),
        [
          "<!-- xuegen:course-state -->",
          "# Demo",
          "",
          "## 计划表",
          "",
          "<!-- xuegen:schedule:start rest=sun -->",
          "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
          "|---|---|---|---|---|",
          "| K1 | 2026-12-09（周三） | 第 1 课 | — | — |",
          "| K2 | 2026-12-11（周五） | 第 2 课 | — | — |",
          "| K3 | 2026-12-15（周二） | 第 3 课 | — | — |",
          "| K4 | 2026-12-16（周三） | 第 4 课 | — | — |",
          "<!-- xuegen:schedule:end -->",
          "",
          "## Learning Record",
          "",
          "### 2026-12-11-01",
          "",
          "- 完成：K1、K2",
          "",
          "## Relationships",
          "",
          "- [[subjects/demo|Demo]]",
          "- [[cycles/c9]]",
          "",
        ].join("\n"),
      );
      const list = await handleDataRequest({ kind: "courses.list" });
      expect(list.ok).toBe(true);
      if (list.ok) {
        const [demo] = list.data as { week: { done: number; total: number } }[];
        expect(demo?.week).toMatchObject({ done: 1, total: 3 });
      }
      const day = await handleDataRequest({ kind: "cycle.day", date: "2026-12-15" });
      expect(day.ok).toBe(true);
      if (day.ok) expect(day.data).toMatchObject({ cycle: "C9", week: 6 });
    } finally {
      if (originalToday === undefined) delete process.env.XUEGEN_TODAY;
      else process.env.XUEGEN_TODAY = originalToday;
    }
  });

  it("cycle.accept and cycle.preview serve the 开周期 wizard data", async () => {
    touch(
      join(vault, "wiki", "cycles", "c1.md"),
      [
        "---",
        "cycle: C1",
        "start: 2026-11-06",
        "end: 2026-12-24",
        "---",
        "",
        "## Weekly Template",
        "",
        "| 星期 | 类型 | 课程 |",
        "|---|---|---|",
        "| 周一 | 深度 | [[subjects/demo\\|Demo]] |",
        "| 周二 | 深度 | [[subjects/demo\\|Demo]] |",
        "| 周三 | 深度 | [[subjects/demo\\|Demo]] |",
        "| 周四 | 深度 | [[subjects/demo\\|Demo]] |",
        "| 周五 | 整合 | — |",
        "| 周六 | 低强度 | — |",
        "| 周日 | 休息 | — |",
        "",
      ].join("\n"),
    );
    touch(
      join(vault, "wiki", "cycles", "route.md"),
      [
        "---",
        "route: 测试路线",
        "start: 2026-11-06",
        "end: 2027-04-08",
        "buffer_weeks: 12",
        "---",
        "",
        "## Cycles",
        "",
        "| 周期 | 开始 | 结束 | 主项 | 辅助（下周期主项） | 状态 |",
        "|---|---|---|---|---|---|",
        "| [[cycles/c1\\|C1]] | 2026-11-06 | 2026-12-24 | 演示科目 | — | 进行中 |",
        "| C2 | 2026-12-25 | 2027-02-11 | 演示科目 | — | 未开始 |",
        "",
      ].join("\n"),
    );
    touch(
      join(vault, "wiki", "subjects", "demo.md"),
      ["# 演示科目", "", "## Courses", "", "- [[courses/demo\\|Demo]]", ""].join("\n"),
    );
    touch(
      join(vault, "wiki", "courses", "demo.md"),
      [
        "# Demo",
        "",
        "## Overall Goals",
        "",
        "- [ ] 最低：不查书写出真值表",
        "- [x] 没有级别的行",
        "",
        "## 计划表",
        "",
        "<!-- xuegen:schedule:start rest=sun days=mon reviews=anki end=2026-12-24 -->",
        "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
        "|---|---|---|---|---|",
        "| D1 | 2026-11-09（周一） | 第 1 课 | — | — |",
        "| D2 | 2026-11-16（周一） | 第 2 课 | — | — |",
        "<!-- xuegen:schedule:end -->",
        "",
        "## Learning Record",
        "",
        "### 2026-11-09-01",
        "",
        "完成：D1",
        "",
      ].join("\n"),
    );

    const accept = await handleDataRequest({ kind: "cycle.accept", cycle: "C1" });
    expect(accept.ok).toBe(true);
    if (accept.ok) {
      expect(accept.data).toEqual({
        cycle: "C1",
        start: "2026-11-06",
        end: "2026-12-24",
        courses: [
          {
            slug: "demo",
            title: "Demo",
            subject: "demo",
            goals: [
              { level: "最低", text: "不查书写出真值表", done: false },
              { level: "", text: "没有级别的行", done: true },
            ],
            lessons: { done: 1, total: 2, remaining: ["D2"] },
          },
        ],
        next: { cycle: "C2", start: "2026-12-25", end: "2027-02-11", mains: ["demo"], status: "未开始" },
      });
    }

    const preview = await handleDataRequest({
      kind: "cycle.preview",
      from: "C1",
      start: "2026-12-25",
      main: ["algo"],
    });
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      const data = preview.data as { days: { date: string; subject: string | null }[] };
      expect(data.days).toHaveLength(7);
      expect(data.days[0]).toMatchObject({ date: "2026-12-25", type: "整合", subject: null });
      expect(data.days[3]).toMatchObject({
        date: "2026-12-28",
        weekday: "周一",
        type: "深度",
        subject: "algo",
      });
    }

    const missing = await handleDataRequest({ kind: "cycle.accept", cycle: "C9" });
    expect(missing).toEqual({
      ok: false,
      code: "script-failed",
      error: expect.stringContaining("没有这个周期"),
    });
  });

  it("subjects.list reads the subject pages", async () => {
    touch(
      join(vault, "wiki", "subjects", "demo-subject.md"),
      [
        "---",
        "layer: A 数学与理论基础",
        "route: 路线外",
        "---",
        "",
        "# 演示科目",
        "",
        "## Materials",
        "",
        "### 书籍",
        "- ◌ 未制定计划 · 拓展 · [[2026-11-05-demo|演示书]]",
        "",
        "## Courses",
        "- [[courses/demo]] - Demo",
        "",
      ].join("\n"),
    );
    const result = await handleDataRequest({ kind: "subjects.list", date: "2026-11-09" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toMatchObject({
        date: "2026-11-09",
        cycle: null,
        subjects: [
          {
            slug: "demo-subject",
            title: "演示科目",
            main: false,
            courses: ["demo"],
            materials: [{ title: "演示书", mark: "none" }],
          },
        ],
      });
    }
  });

  it("cards.add then cards.stats reports the new unsynced card", async () => {
    const add = await handleDataRequest({ kind: "cards.add", deck: "Demo", front: "问题？", back: "答案" });
    expect(add.ok).toBe(true);
    const stats = await handleDataRequest({ kind: "cards.stats" });
    if (stats.ok) {
      const data = stats.data as { total: number; unsynced: number };
      expect(data.total).toBe(1);
      expect(data.unsynced).toBe(1);
    }
  });

  it("returns vault-missing when wiki.json is absent", async () => {
    rmSync(join(home, "wiki.json"));
    const result = await handleDataRequest({ kind: "courses.list" });
    expect(result).toEqual({
      ok: false,
      code: "vault-missing",
      error: expect.stringContaining("未配置知识库"),
    });
  });

  it("wiki.read returns vault-missing when wiki.json is absent", async () => {
    rmSync(join(home, "wiki.json"));
    const result = await handleDataRequest({
      kind: "wiki.read",
      path: join(vault, "wiki", "knowledge", "a.md"),
    });
    expect(result).toEqual({
      ok: false,
      code: "vault-missing",
      error: expect.stringContaining("未配置知识库"),
    });
  });

  it("plan.undoable and plan.undo return vault-missing when wiki.json is absent", async () => {
    rmSync(join(home, "wiki.json"));
    const missing = {
      ok: false,
      code: "vault-missing",
      error: expect.stringContaining("未配置知识库"),
    };
    expect(await handleDataRequest({ kind: "plan.undoable", since: "2026-11-14T16:00:00+08:00" })).toEqual(
      missing,
    );
    expect(await handleDataRequest({ kind: "plan.undo", since: "2026-11-14T16:00:00+08:00" })).toEqual(
      missing,
    );
  });

  it("plan.undoable passes the vault and --since through to plan-undo.mjs list", async () => {
    // The vault here is not a jj repo, so a valid --since reaches the script's
    // jj check; a malformed one fails earlier inside the script itself — both
    // prove the arguments arrive.
    const badSince = await handleDataRequest({ kind: "plan.undoable", since: "不是时间" });
    expect(badSince.ok).toBe(false);
    if (!badSince.ok) {
      expect(badSince.code).toBe("script-failed");
      expect(badSince.error).toContain("--since 不是合法的 ISO 时间：不是时间");
    }
    const notJj = await handleDataRequest({ kind: "plan.undoable", since: "2026-11-14T16:00:00+08:00" });
    expect(notJj.ok).toBe(false);
    if (!notJj.ok) expect(notJj.error).toContain("撤销需要库在 jj 下");
  });

  it("history.list passes the vault and --days through to history.mjs list", async () => {
    // The vault here is not a jj repo, so a valid --days reaches the script's
    // jj check and fails there — proof the arguments arrive.
    const notJj = await handleDataRequest({ kind: "history.list", days: 30 });
    expect(notJj.ok).toBe(false);
    if (!notJj.ok) {
      expect(notJj.code).toBe("script-failed");
      expect(notJj.error).toContain("历史需要库在 jj 下");
    }
  });

  it("history.undo passes --ids and resolveWorkspace() as --workspace to the script", async () => {
    const workspace = mkdtempSync(join(tmpdir(), "xuegen-data-ws-"));
    const previous = process.env.XUEGEN_DESKTOP_CWD;
    process.env.XUEGEN_DESKTOP_CWD = workspace;
    try {
      const notJj = await handleDataRequest({ kind: "history.undo", ids: ["0123abcd"] });
      expect(notJj.ok).toBe(false);
      if (!notJj.ok) expect(notJj.error).toContain("历史需要库在 jj 下");
    } finally {
      if (previous === undefined) delete process.env.XUEGEN_DESKTOP_CWD;
      else process.env.XUEGEN_DESKTOP_CWD = previous;
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("plan.undo passes --since and resolveWorkspace() as --workspace to the script", async () => {
    const workspace = mkdtempSync(join(tmpdir(), "xuegen-data-ws-"));
    const previous = process.env.XUEGEN_DESKTOP_CWD;
    process.env.XUEGEN_DESKTOP_CWD = workspace;
    try {
      // A corrupt journal proves the workspace reached recoverInternal (the
      // script would otherwise read the real ~/learning workspace).
      mkdirSync(join(workspace, ".close"), { recursive: true });
      writeFileSync(join(workspace, ".close", "journal.json"), "{broken", "utf8");
      const journal = await handleDataRequest({ kind: "plan.undo", since: "2026-11-14T16:00:00+08:00" });
      expect(journal.ok).toBe(false);
      if (!journal.ok) expect(journal.error).toContain("收课提交日志损坏");
      rmSync(join(workspace, ".close"), { recursive: true });
      const badSince = await handleDataRequest({ kind: "plan.undo", since: "不是时间" });
      expect(badSince.ok).toBe(false);
      if (!badSince.ok) expect(badSince.error).toContain("--since 不是合法的 ISO 时间：不是时间");
      const notJj = await handleDataRequest({ kind: "plan.undo", since: "2026-11-14T16:00:00+08:00" });
      expect(notJj.ok).toBe(false);
      if (!notJj.ok) expect(notJj.error).toContain("撤销需要库在 jj 下");
    } finally {
      if (previous === undefined) delete process.env.XUEGEN_DESKTOP_CWD;
      else process.env.XUEGEN_DESKTOP_CWD = previous;
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it.runIf(hasJj)("plan.undoable/plan.undo run end to end on a jj vault", async () => {
    execFileSync("jj", ["git", "init"], { cwd: vault, stdio: "pipe" });
    const undoable = await handleDataRequest({ kind: "plan.undoable", since: "2026-11-14T16:00:00+08:00" });
    expect(undoable).toEqual({ ok: true, data: [] });
    const workspace = mkdtempSync(join(tmpdir(), "xuegen-data-ws-"));
    const previous = process.env.XUEGEN_DESKTOP_CWD;
    process.env.XUEGEN_DESKTOP_CWD = workspace;
    try {
      const undo = await handleDataRequest({ kind: "plan.undo", since: "2026-11-14T16:00:00+08:00" });
      expect(undo.ok).toBe(false);
      if (!undo.ok) expect(undo.error).toContain("这一轮没有提交过计划改动");
    } finally {
      if (previous === undefined) delete process.env.XUEGEN_DESKTOP_CWD;
      else process.env.XUEGEN_DESKTOP_CWD = previous;
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("check.last is null before any run; check.run runs both checks and persists the result", async () => {
    expect(await handleDataRequest({ kind: "check.last" })).toEqual({ ok: true, data: null });
    const result = await handleDataRequest({ kind: "check.run" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        checkedAt: string;
        vault: { where: string | null; kind: string }[];
        courses: { where: string | null; kind: string }[];
      };
      // The writable demo course page must surface as a not-readonly problem.
      expect(data.courses.map((problem) => problem.kind)).toContain("not-readonly");
      for (const problem of [...data.vault, ...data.courses]) {
        expect(problem.where === null || !problem.where.includes("/")).toBe(true);
      }
      expect(await handleDataRequest({ kind: "check.last" })).toEqual(result);
    }
  });

  it("sessions.others lists sessions from the other folders under <home>/sessions", async () => {
    const mine = join(home, "sessions", "--Users-me-app--");
    mkdirSync(mine, { recursive: true });
    const current = join(mine, "2026-11-08T09-00-00-000Z_a.jsonl");
    writeFileSync(current, "", "utf8");
    const other = join(home, "sessions", "--Users-alice-foo--");
    mkdirSync(other, { recursive: true });
    writeFileSync(
      join(other, "2026-11-07T10-00-00-000Z_s.jsonl"),
      JSON.stringify({ type: "message", message: { role: "user", content: "别处的会话" } }),
      "utf8",
    );
    const result = await handleDataRequest({ kind: "sessions.others", current });
    expect(result).toEqual({
      ok: true,
      data: [
        {
          dir: "--Users-alice-foo--",
          label: "foo",
          sessions: [expect.objectContaining({ firstUser: "别处的会话" })],
        },
      ],
    });
  });

  it("sessions.exists reports whether an own session file is on disk", async () => {
    const dir = join(home, "sessions", "--Users-me-app--");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "2026-11-08T09-00-00-000Z_a.jsonl");
    writeFileSync(file, "", "utf8");
    expect(await handleDataRequest({ kind: "sessions.exists", file })).toEqual({ ok: true, data: true });
    expect(await handleDataRequest({ kind: "sessions.exists", file: join(dir, "missing.jsonl") })).toEqual({
      ok: true,
      data: false,
    });
  });

  it("course.stop and course.resume toggle the 停用 line through the staging transaction", async () => {
    const workspace = mkdtempSync(join(tmpdir(), "xuegen-data-ws-"));
    const previous = process.env.XUEGEN_DESKTOP_CWD;
    process.env.XUEGEN_DESKTOP_CWD = workspace;
    const page = join(vault, "wiki", "courses", "demo.md");
    try {
      // The plan-staging transaction requires the wiki index and log to exist.
      touch(join(vault, "wiki", "index.md"), "# 索引\n");
      touch(join(vault, "wiki", "log.md"), "# 学习日志\n");
      const stop = await handleDataRequest({ kind: "course.stop", slug: "demo" });
      expect(stop).toEqual({
        ok: true,
        data: { slug: "demo", action: "stop", date: localDate(), firstLesson: null },
      });
      expect(readFileSync(page, "utf8")).toContain("状态：停用");
      // A repeated stop fails without touching the vault again.
      const again = await handleDataRequest({ kind: "course.stop", slug: "demo" });
      expect(again.ok).toBe(false);
      if (!again.ok) expect(again.error).toContain("这门课已经停用了");
      const resume = await handleDataRequest({ kind: "course.resume", slug: "demo" });
      expect(resume).toEqual({
        ok: true,
        data: { slug: "demo", action: "resume", date: localDate(), firstLesson: null },
      });
      expect(readFileSync(page, "utf8")).not.toContain("状态：停用");
    } finally {
      execFileSync("chmod", ["-R", "u+rwX", vault]);
      if (previous === undefined) delete process.env.XUEGEN_DESKTOP_CWD;
      else process.env.XUEGEN_DESKTOP_CWD = previous;
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("course.compactPreview previews and course.compactApply writes the compacted schedule", async () => {
    const page = join(vault, "wiki", "courses", "demo.md");
    const rows = [1, 2, 3, 4, 5, 6]
      .map((n) => `| D${n} | ${["2026-11-09", "2026-11-11", "2026-11-16", "2026-11-18", "2026-11-23", "2026-11-25"][n - 1]}（周一） | 第 ${n} 课 | — | — |`)
      .join("\n");
    touch(
      page,
      [
        "<!-- xuegen:course-state -->",
        "# Demo",
        "",
        "## 计划表",
        "",
        "<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki -->",
        "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
        "|---|---|---|---|---|",
        rows,
        "<!-- xuegen:schedule:end -->",
        "",
        "## Learning Record",
        "### 2026-11-18-01",
        "完成：D1、D2、D3、D4、D5",
        "",
      ].join("\n"),
    );
    try {
      const preview = await handleDataRequest({
        kind: "course.compactPreview",
        slug: "demo",
        today: "2026-11-18",
      });
      expect(preview.ok).toBe(true);
      if (preview.ok) {
        const data = preview.data as { moves: { id: string; to: string }[]; written: boolean };
        expect(data.moves).toEqual([{ id: "D6", from: "2026-11-25", to: "2026-11-23" }]);
        expect(data.written).toBe(false);
      }
      expect(readFileSync(page, "utf8")).toContain("| D6 | 2026-11-25（周一） |");
      const applied = await handleDataRequest({
        kind: "course.compactApply",
        slug: "demo",
        today: "2026-11-18",
      });
      expect(applied.ok).toBe(true);
      if (applied.ok) expect((applied.data as { written: boolean }).written).toBe(true);
      expect(readFileSync(page, "utf8")).toContain("| D6 | 2026-11-23（周一） |");
    } finally {
      execFileSync("chmod", ["-R", "u+rwX", vault]);
    }
  });

  it("prefs.list and prefs.remove read and trim the 讲解偏好 section", async () => {
    touch(
      join(vault, "wiki", "subjects", "demo.md"),
      ["# 演示科目", "", "## 讲解偏好", "", "- 默认风格：细讲", "- 别用比喻", ""].join("\n"),
    );
    const list = await handleDataRequest({ kind: "prefs.list" });
    expect(list).toEqual({
      ok: true,
      data: [
        {
          subject: "demo",
          title: "演示科目",
          lines: [
            { text: "默认风格：细讲", style: true },
            { text: "别用比喻", style: false },
          ],
        },
      ],
    });
    const remove = await handleDataRequest({ kind: "prefs.remove", subject: "demo", text: "别用比喻" });
    expect(remove).toEqual({ ok: true, data: { subject: "demo", removed: "别用比喻" } });
    const page = join(vault, "wiki", "subjects", "demo.md");
    expect(readFileSync(page, "utf8")).not.toContain("别用比喻");
    const gone = await handleDataRequest({ kind: "prefs.remove", subject: "demo", text: "别用比喻" });
    expect(gone.ok).toBe(false);
    if (!gone.ok) expect(gone.error).toContain("这条偏好已经不在了");
  });

  it("routine.list reads the routine page through routine.mjs", async () => {
    const page = join(vault, "wiki", "routine.md");
    touch(
      page,
      [
        "# 每日必做",
        "",
        "## 条目",
        "- 背单词 30 个 · 一二三四五六日",
        "- 锻炼 20 分钟 · 一三六",
        "",
        "## 记录",
        "- 2026-12-05：锻炼 20 分钟",
        "",
      ].join("\n"),
    );
    const result = await handleDataRequest({ kind: "routine.list", date: "2026-12-05" });
    expect(result).toEqual({
      ok: true,
      data: {
        items: [
          { name: "背单词 30 个", days: [1, 2, 3, 4, 5, 6, 7] },
          { name: "锻炼 20 分钟", days: [1, 3, 6] },
        ],
        date: "2026-12-05",
        due: ["背单词 30 个", "锻炼 20 分钟"],
        done: ["锻炼 20 分钟"],
        week: expect.any(Array),
      },
    });
    const checked = await handleDataRequest({
      kind: "routine.edit",
      op: "check",
      name: "背单词 30 个",
      date: "2026-12-05",
    });
    expect(checked.ok).toBe(true);
    expect(readFileSync(page, "utf8")).toContain("- 2026-12-05：背单词 30 个；锻炼 20 分钟");
  });

  it("anki.status reports not running when Anki is unreachable", async () => {
    // Stub fetch to simulate a closed Anki: the real probe would otherwise hit a
    // developer's running AnkiConnect on 127.0.0.1:8765 and report running:true,
    // making this test depend on the host (it is meant to check the "unreachable"
    // path). Restored in the finally block.
    const originalFetch = globalThis.fetch;
    globalThis.fetch = () => Promise.reject(new Error("ECONNREFUSED"));
    try {
      const result = await handleDataRequest({ kind: "anki.status" });
      expect(result).toEqual({ ok: true, data: { running: false } });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
  it("subject.outline asks domain.mjs for the course outline with --today", async () => {
    touch(
      join(vault, "wiki", "subjects", "demo.md"),
      ["# 演示科目", "", "## Courses", "", "- [[courses/demo|Demo]]", ""].join("\n"),
    );
    touch(
      join(vault, "wiki", "courses", "demo.md"),
      [
        "# Demo",
        "",
        "原书 [[shelf/epp|Epp]]。",
        "",
        "## 计划表",
        "",
        "<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki end=2026-12-31 -->",
        "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
        "| --- | --- | --- | --- | --- |",
        "| D1 | 2026-11-16 | 第一课 | Ch3 §3.1 | 完成 |",
        "| D2 | 2026-11-18 | 第二课 | Ch3 §3.2 | 完成 |",
        "<!-- xuegen:schedule:end -->",
        "",
        "## Learning Record",
        "",
      ].join("\n"),
    );
    touch(
      join(vault, "wiki", "shelf", "epp.md"),
      [
        "---",
        "kind: book",
        "slot: planned",
        "status: reading",
        'title: "Epp"',
        'short: "Epp"',
        "started: 2026-11-16",
        "position: 0",
        "---",
        "",
        "# Epp",
        "",
        "## 分段",
        "",
        "1. Ch3 §3.1–3.2 pp.108–130",
        "",
        "## 目录",
        "",
        "- Ch3 量化命题逻辑 · pp.108–159",
        "",
      ].join("\n"),
    );
    const result = await handleDataRequest({
      kind: "subject.outline",
      subject: "demo",
      today: "2026-11-16",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        courses: {
          book: string | null;
          lessons: { id: string; date: string; content: string }[];
          overview: { toc: { label: string }[] } | null;
        }[];
      };
      expect(data.courses).toHaveLength(1);
      expect(data.courses[0]?.book).toBe("epp");
      expect(data.courses[0]?.lessons.map((lesson) => ({
        id: lesson.id,
        date: lesson.date,
        content: lesson.content,
      }))).toEqual([
        { id: "D1", date: "2026-11-16", content: "第一课" },
        { id: "D2", date: "2026-11-18", content: "第二课" },
      ]);
      expect(data.courses[0]?.overview?.toc).toEqual([
        { label: "Ch3", title: "量化命题逻辑", from: 108, to: 159, sections: [] },
      ]);
    }
  });

  it("subject.structure asks domain.mjs for the knowledge structure with --today", async () => {
    touch(
      join(vault, "wiki", "subjects", "demo.md"),
      ["# 演示科目", "", "## Courses", "", "- [[courses/demo|Demo]]", ""].join("\n"),
    );
    touch(
      join(vault, "wiki", "courses", "demo.md"),
      [
        "# Demo",
        "",
        "原书 [[shelf/epp|Epp]]。",
        "",
        "## 计划表",
        "",
        "<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki end=2026-12-31 -->",
        "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
        "| --- | --- | --- | --- | --- |",
        "| D1 | 2026-11-16 | Ch3 §3.1：谓词 | Ch3 §3.1 | 完成 |",
        "| D2 | 2026-11-18 | Ch3 §3.2：量词 | Ch3 §3.2 | 完成 |",
        "<!-- xuegen:schedule:end -->",
        "",
        "## Learning Record",
        "",
      ].join("\n"),
    );
    touch(
      join(vault, "wiki", "shelf", "epp.md"),
      [
        "---",
        "kind: book",
        "slot: planned",
        "status: reading",
        'title: "Epp"',
        'short: "Epp"',
        "started: 2026-11-16",
        "position: 0",
        'source: "[[knowledge/sources/epp-source|Epp]]"',
        "---",
        "",
        "# Epp",
        "",
        "## 分段",
        "",
        "1. Ch3 §3.1–3.2 pp.108–130",
        "",
        "## 目录",
        "",
        "- Ch3 量化命题逻辑 · pp.108–159",
        "",
      ].join("\n"),
    );
    touch(join(vault, "wiki", "knowledge", "sources", "epp-source.md"), "# Epp\n");
    touch(
      join(vault, "wiki", "knowledge", "concepts", "demo", "010-predicate.md"),
      [
        "---",
        'sources: ["[[knowledge/sources/epp-source]] Ch3 §3.1 pp.108–120"]',
        "section: 谓词",
        "---",
        "",
        "# 谓词",
        "",
        "## Definition",
        "",
        "带变量的句子。",
        "",
      ].join("\n"),
    );
    const result = await handleDataRequest({
      kind: "subject.structure",
      subject: "demo",
      today: "2026-11-16",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        course: { slug: string; book: string | null } | null;
        today: { lesson: string; date: string; content: string; plan: string[]; done: boolean } | null;
        chapters: { label: string; state: string; sections: { titleZh: string | null; plan: string[] }[] }[];
      };
      expect(data.course?.slug).toBe("demo");
      expect(data.course?.book).toBe("epp");
      expect(data.today).toEqual({
        lesson: "D1",
        date: "2026-11-16",
        content: "Ch3 §3.1：谓词",
        plan: ["谓词"],
        done: false,
      });
      expect(data.chapters).toHaveLength(1);
      expect(data.chapters[0]?.label).toBe("Ch3");
      expect(data.chapters[0]?.state).toBe("now");
      expect(data.chapters[0]?.sections[0]?.titleZh).toBe("谓词");
      expect(data.chapters[0]?.sections[0]?.plan).toEqual(["谓词"]);
    }
  });

  it("lectures.list asks course/lectures.mjs for the subject's raw and notes", async () => {
    touch(join(vault, "wiki", "subjects", "demo.md"), "# 演示科目\n");
    touch(
      join(vault, "wiki", "courses", "demo.md"),
      [
        "# Demo",
        "",
        "## Relationships",
        "",
        "- 科目：[[subjects/demo]]",
        "",
        "## 计划表",
        "",
        "<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki end=2026-12-31 -->",
        "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
        "| --- | --- | --- | --- | --- |",
        "| D1 | 2026-12-09 | 第一课 | Ch3 §3.1 | 完成 |",
        "<!-- xuegen:schedule:end -->",
        "",
        "## Learning Record",
        "",
        "### 2026-12-09-01",
        "",
        "- 完成：D1",
        "",
      ].join("\n"),
    );
    touch(
      join(vault, "wiki", "courses", "demo", "lectures", "raw", "2026-12-09-01234567.md"),
      ["---", "kind: lecture-raw", "course: demo", "date: 2026-12-09", "session: 0123456789abcdef", "---", ""].join("\n"),
    );
    const result = await handleDataRequest({ kind: "lectures.list", subject: "demo" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        subject: string;
        courses: { slug: string; raw: { path: string; date: string; lessons: string[]; topic: string | null }[] }[];
      };
      expect(data.subject).toBe("demo");
      expect(data.courses).toHaveLength(1);
      expect(data.courses[0]?.slug).toBe("demo");
      expect(data.courses[0]?.raw).toEqual([
        {
          path: "wiki/courses/demo/lectures/raw/2026-12-09-01234567.md",
          date: "2026-12-09",
          session: "0123456789abcdef",
          lessons: ["D1"],
          topic: "第一课",
        },
      ]);
    }
  });

});
