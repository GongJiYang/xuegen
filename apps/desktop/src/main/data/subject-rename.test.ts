// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleDataRequest } from "./handler.js";
import { writeScope, writesVault } from "./vault-notify.js";
import { isDataRequest } from "../../shared/data-protocol.js";
import type { SubjectRenameResult } from "../../shared/subject-structure.js";

let dir: string | null = null;
let home: string;
let vault: string;
const originalHome = process.env.XUEGEN_HOME;

function put(rel: string, text: string): void {
  const file = join(vault, rel);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
}

function canvasText(id: string, title: string, worked: string): string {
  return JSON.stringify({
    nodes: [],
    edges: [],
    xuegen: {
      version: 1,
      title,
      subject: "math",
      home: true,
      created: "2026-12-01T00:00:00.000Z",
      updated: "2026-12-02T00:00:00.000Z",
      worked,
      extra: id,
    },
  });
}

function makeVault(): void {
  put("wiki/subjects/math.md", "---\nroute: C1 主项\nrelated: []\n---\n\n# 甲学科\n\n## Courses\n- [[courses/a|甲课]]\n");
  put("wiki/subjects/other.md", "---\nroute: 路线外\nrelated: []\n---\n\n# 乙学科\n");
  put("wiki/subjects.md", "# 科目\n\n## 当前周期\n- C1 · 甲学科 + 乙学科\n\n- [[subjects/math|甲学科]]\n");
  put("wiki/index.md", "# 索引\n\n## 科目\n- [[subjects/math]] - 甲学科\n");
  put(
    "wiki/cycles/c1.md",
    [
      "---",
      "cycle: C1",
      "start: 2026-11-02",
      "end: 2026-12-27",
      "---",
      "",
      "# C1 · 甲学科 + 乙学科",
      "",
      "## Weekly Template",
      "",
      "| 星期 | 类型 | 主项 | 辅助 |",
      "|---|---|---|---|",
      "| 周一 | 深度 | [[subjects/math\\|甲學]] | — |",
      "| 周二 | 深度 | [[subjects/math\\|甲學]] | — |",
      "| 周三 | 深度 | [[subjects/math\\|甲學]] | — |",
      "| 周四 | 深度 | [[subjects/math\\|甲學]] | — |",
      "| 周五 | 整合 | — | — |",
      "| 周六 | 低强度 | — | — |",
      "| 周日 | 休息 | — | — |",
      "",
    ].join("\n"),
  );
  put("wiki/cycles/route.md", "# 路线\n\n## Cycles\n\n| 周期 | 开始 | 结束 | 主项 | 辅助 | 状态 |\n|---|---|---|---|---|---|\n| C1 | 2026-11-02 | 2026-12-27 | 甲学科 | — | 进行中 |\n");
  put("wiki/canvases/2026-12-01-01.canvas", canvasText("home", "甲学科", "2026-12-02T00:00:00.000Z"));
  put("wiki/canvases/2026-12-03-01.canvas", JSON.stringify({ nodes: [], edges: [], xuegen: { version: 1, title: "第二张", subject: "math", created: "2026-12-03T00:00:00.000Z", updated: "2026-12-03T00:00:00.000Z", worked: "2026-12-03T00:00:00.000Z" } }));
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "xuegen-subject-rename-"));
  home = join(dir, "home");
  vault = join(dir, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(vault, { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  process.env.XUEGEN_HOME = home;
  makeVault();
});

afterEach(() => {
  process.env.XUEGEN_HOME = originalHome;
  if (dir !== null) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("subject.rename 数据请求", () => {
  it("校验请求形状", () => {
    expect(isDataRequest({ kind: "subject.rename", id: "math", title: "新名字" })).toBe(true);
    expect(isDataRequest({ kind: "subject.rename", id: "math", title: "新名字", restore: { title: "旧", short: "旧短" } })).toBe(true);
    expect(isDataRequest({ kind: "subject.rename", id: "math", title: "新名字", restore: { title: "旧", short: null, shorts: { c1: "短" } } })).toBe(true);
    expect(
      isDataRequest({
        kind: "subject.rename",
        id: "math",
        title: "新名字",
        restore: {
          title: "旧",
          short: "旧短",
          courseAliases: [{ file: "wiki/subjects/math.md", course: "a", from: "旧短", to: "新短", occurrence: 1 }],
        },
      }),
    ).toBe(true);
    for (const bad of [
      { kind: "subject.rename" },
      { kind: "subject.rename", id: "Bad_Id", title: "新" },
      { kind: "subject.rename", id: "math", title: "" },
      { kind: "subject.rename", id: "math", title: "长".repeat(61) },
      { kind: "subject.rename", id: "math", title: "新", restore: "x" },
      { kind: "subject.rename", id: "math", title: "新", restore: { title: "", short: null } },
      { kind: "subject.rename", id: "math", title: "新", restore: { title: "旧", short: 1 } },
      { kind: "subject.rename", id: "math", title: "新", restore: { title: "旧", short: null, extra: 1 } },
      {
        kind: "subject.rename",
        id: "math",
        title: "新",
        restore: { title: "旧", short: null, courseAliases: [{ file: "f", course: "c", from: "a", to: "b", occurrence: 0 }] },
      },
      {
        kind: "subject.rename",
        id: "math",
        title: "新",
        restore: { title: "旧", short: null, courseAliases: [{ file: "f", course: "c", from: "a", to: "b", occurrence: 1, extra: 1 }] },
      },
    ]) {
      expect(isDataRequest(bad), JSON.stringify(bad)).toBe(false);
    }
    expect(writesVault("subject.rename")).toBe(true);
    expect(writeScope("subject.rename")).toBe("all");
  });

  it("改名后 md 一起变，主画布标题跟着变、worked 不变、统计还是不算改过，并备份进同一个目录", async () => {
    const response = await handleDataRequest({ kind: "subject.rename", id: "math", title: "丙学科" });
    expect(response.ok).toBe(true);
    if (!response.ok) return;
    const data = response.data as SubjectRenameResult;
    expect(data.changed).toBe(true);
    expect(data.before.title).toBe("甲学科");
    expect(data.after.title).toBe("丙学科");
    expect(data.before.short).toBe("甲學");
    expect(data.after.short).toBe("丙学科");
    expect(data.files).toEqual([
      "wiki/subjects/math.md",
      "wiki/subjects.md",
      "wiki/index.md",
      "wiki/cycles/c1.md",
      "wiki/cycles/route.md",
    ]);
    expect(data.jj).toBe("skipped");
    expect(data.canvas).toMatchObject({ id: "2026-12-01-01", changed: true });
    expect(data.canvas.error).toBeUndefined();
    expect(data.backup).not.toBeNull();
    const backup = data.backup as string;
    expect(backup.startsWith(join(home, "backups", "subjects"))).toBe(true);
    expect(existsSync(join(backup, "manifest.json"))).toBe(true);
    const manifest = JSON.parse(readFileSync(join(backup, "manifest.json"), "utf8")) as { files: string[]; canvas: { id: string } };
    expect(manifest.files).toContain("canvas-2026-12-01-01.canvas");
    expect(manifest.canvas.id).toBe("2026-12-01-01");
    const backupCanvas = readFileSync(join(backup, "canvas-2026-12-01-01.canvas"), "utf8");
    expect(JSON.parse(backupCanvas).xuegen.title).toBe("甲学科");
    const canvas = JSON.parse(readFileSync(join(vault, "wiki/canvases/2026-12-01-01.canvas"), "utf8")) as {
      xuegen: { title: string; worked: string; updated: string };
    };
    expect(canvas.xuegen.title).toBe("丙学科");
    expect(canvas.xuegen.worked).toBe("2026-12-02T00:00:00.000Z");
    expect(canvas.xuegen.updated).not.toBe("2026-12-02T00:00:00.000Z");
    expect(readFileSync(join(vault, "wiki/subjects/math.md"), "utf8")).toContain("# 丙学科\n");
    expect(readFileSync(join(vault, "wiki/cycles/route.md"), "utf8")).toContain("| 丙学科 |");
    expect(readdirSync(join(vault, "wiki/canvases")).sort()).toEqual(["2026-12-01-01.canvas", "2026-12-03-01.canvas"]);
  });

  it("撤销用 before 改回去，md 和画布标题恢复，中间用户改动保留", async () => {
    const response = await handleDataRequest({ kind: "subject.rename", id: "math", title: "丙学科" });
    expect(response.ok).toBe(true);
    if (!response.ok) return;
    const data = response.data as SubjectRenameResult;
    const page = readFileSync(join(vault, "wiki/subjects/math.md"), "utf8");
    writeFileSync(join(vault, "wiki/subjects/math.md"), `${page}\n用户改的内容。\n`, "utf8");
    const undo = await handleDataRequest({
      kind: "subject.rename",
      id: "math",
      title: data.before.title,
      restore: data.before,
    });
    expect(undo.ok).toBe(true);
    if (!undo.ok) return;
    const undone = undo.data as SubjectRenameResult;
    expect(undone.after.title).toBe("甲学科");
    expect(undone.canvas.changed).toBe(true);
    expect(readFileSync(join(vault, "wiki/subjects/math.md"), "utf8")).toContain("# 甲学科\n");
    expect(readFileSync(join(vault, "wiki/subjects/math.md"), "utf8")).toContain("用户改的内容。");
    expect(readFileSync(join(vault, "wiki/subjects.md"), "utf8")).toContain("C1 · 甲学科 + 乙学科");
    const canvas = JSON.parse(readFileSync(join(vault, "wiki/canvases/2026-12-01-01.canvas"), "utf8")) as {
      xuegen: { title: string; worked: string };
    };
    expect(canvas.xuegen.title).toBe("甲学科");
    expect(canvas.xuegen.worked).toBe("2026-12-02T00:00:00.000Z");
  });

  it("没有主画布不算失败，返回原因；画布坏了也能改名", async () => {
    rmSync(join(vault, "wiki/canvases/2026-12-01-01.canvas"));
    writeFileSync(join(vault, "wiki/canvases/2026-12-03-01.canvas"), JSON.stringify({ nodes: [], edges: [], xuegen: { version: 1, title: "第二张", subject: "math", home: false, created: "c", updated: "u" } }));
    const noHome = await handleDataRequest({ kind: "subject.rename", id: "math", title: "无主画布" });
    expect(noHome.ok).toBe(true);
    if (noHome.ok) {
      const data = noHome.data as SubjectRenameResult;
      expect(data.changed).toBe(true);
      expect(data.canvas).toMatchObject({ id: null, changed: false });
      expect(typeof data.canvas.error).toBe("string");
    }
    writeFileSync(join(vault, "wiki/canvases/2026-12-01-01.canvas"), "{ broken", "utf8");
    const broken = await handleDataRequest({ kind: "subject.rename", id: "math", title: "坏画布也改名" });
    expect(broken.ok).toBe(true);
    if (broken.ok) {
      const data = broken.data as SubjectRenameResult;
      expect(data.changed).toBe(true);
      expect(data.canvas.changed).toBe(false);
      expect(typeof data.canvas.error).toBe("string");
    }
    expect(readFileSync(join(vault, "wiki/subjects/math.md"), "utf8")).toContain("# 坏画布也改名\n");
  });

  it("失败时不写库，也不留空的备份目录", async () => {
    const before = readFileSync(join(vault, "wiki/subjects/math.md"), "utf8");
    const response = await handleDataRequest({ kind: "subject.rename", id: "math", title: "乙学科" });
    expect(response.ok).toBe(false);
    if (!response.ok) expect(response.error).toContain("已经有一个科目叫「乙学科」了");
    expect(readFileSync(join(vault, "wiki/subjects/math.md"), "utf8")).toBe(before);
    expect(existsSync(join(home, "backups", "subjects"))).toBe(false);
  });

  it("改名和建科目、同一科同时改两次都排队", async () => {
    const [first, second] = await Promise.all([
      handleDataRequest({ kind: "subject.rename", id: "math", title: "先改的名字" }),
      handleDataRequest({ kind: "subject.rename", id: "math", title: "后改的名字" }),
    ]);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect((first.data as SubjectRenameResult).after.title).toBe("先改的名字");
      expect((second.data as SubjectRenameResult).after.title).toBe("后改的名字");
    }
    expect(readFileSync(join(vault, "wiki/subjects/math.md"), "utf8")).toContain("# 后改的名字\n");
    const created = await handleDataRequest({ kind: "subject.create", title: "新科目" });
    expect(created.ok).toBe(true);
    const renamed = await handleDataRequest({ kind: "subject.rename", id: "math", title: "又改一次" });
    expect(renamed.ok).toBe(true);
    if (renamed.ok) expect((renamed.data as SubjectRenameResult).after.title).toBe("又改一次");
  });
});


describe("subject.rename 写入 former（#678）", () => {
  it("改名记下旧短名和旧名，撤销后科目页逐字节一样", async () => {
    const original = readFileSync(join(vault, "wiki/subjects/math.md"), "utf8");
    const response = await handleDataRequest({ kind: "subject.rename", id: "math", title: "丙学科" });
    expect(response.ok).toBe(true);
    if (!response.ok) return;
    const data = response.data as SubjectRenameResult;
    const renamed = readFileSync(join(vault, "wiki/subjects/math.md"), "utf8");
    expect(renamed).toContain("former: [甲學, 甲学科]");
    expect(data.before.former).toBeDefined();
    const undo = await handleDataRequest({
      kind: "subject.rename",
      id: "math",
      title: data.before.title,
      restore: JSON.parse(JSON.stringify(data.before)) as typeof data.before,
    });
    expect(undo.ok).toBe(true);
    expect(readFileSync(join(vault, "wiki/subjects/math.md"), "utf8")).toBe(original);
  });
});
