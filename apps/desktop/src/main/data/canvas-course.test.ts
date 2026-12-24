// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CanvasDoc } from "../../shared/canvas-doc.js";
import type { CanvasFromCoursePreviewResult, CanvasFromCourseResult } from "../../shared/canvas-course.js";
import { handleDataRequest } from "./handler.js";
import { writesVault } from "./vault-notify.js";

let base: string;
let home: string;
let vault: string;
const originalHome = process.env.XUEGEN_HOME;
const originalToday = process.env.XUEGEN_TODAY;

function put(relative: string, text: string): void {
  const file = join(vault, relative);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
}

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "xuegen-course-canvas-"));
  home = join(base, "home");
  vault = join(base, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(vault, "wiki"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  process.env.XUEGEN_HOME = home;
  process.env.XUEGEN_TODAY = "2026-12-22";
  put(
    "wiki/subjects/astronomy.md",
    "# 天文学\n\n## Courses\n- [[courses/orbits]]\n",
  );
  put(
    "wiki/courses/orbits.md",
    [
      "<!-- xuegen:course-state -->",
      "# 轨道力学",
      "",
      "原书见 [[shelf/stars|Stars]]。",
      "",
      "## Learning Record",
      "",
      "### 2026-12-01-01（收课：D1 · 落体）",
      "",
      "- 完成：D1",
      "- 存库：[[knowledge/concepts/astronomy/040-stored|存库页]]",
      "",
    ].join("\n"),
  );
  put(
    "wiki/shelf/stars.md",
    [
      "---",
      "kind: book",
      "slot: planned",
      "mode: course",
      "title: Stars",
      "short: Stars",
      'source: "[[knowledge/sources/stars-source|Stars]]"',
      'file: "raw/books/stars.md"',
      "page_offset: 0",
      "---",
      "",
      "# Stars",
      "",
      "## 目录",
      "- Ch2 Gravity · pp.10–30",
      "  - §2.1 Fall · pp.10–15",
      "  - §2.2 Orbit · pp.16–30",
      "- Ch3 Light · pp.31–50",
      "  - §3.1 Ray · pp.31–50",
      "",
      "## 分段",
      "1. Ch2 pp.10–30",
    ].join("\n"),
  );
  put(
    "raw/books/stars.md",
    [
      "# Stars",
      "",
      "## 2.1 Fall",
      "line 1",
      "line 2",
      "",
      "## 2.2 Orbit",
      "line 3",
      "",
      "## 3.1 Ray",
      "line 4",
    ].join("\n"),
  );
  const concept = (name: string, title: string, body: string) =>
    put(`wiki/knowledge/concepts/astronomy/${name}.md`, body);
  concept(
    "010-fall",
    "落体",
    ["---", 'sources: ["[[knowledge/sources/stars-source]] §2.1 pp.10–15"]', "---", "", "# 落体", "", "## Definition", "", "所有物体同样下落。", ""].join("\n"),
  );
  concept(
    "020-orbit",
    "轨道",
    ["---", 'sources: ["[[knowledge/sources/stars-source]] §2.2 pp.16–30"]', "---", "", "# 轨道", "", "## Definition", "", "轨道是受引力约束的路径。", ""].join("\n"),
  );
  concept(
    "030-ray",
    "光线",
    ["---", 'sources: ["[[knowledge/sources/stars-source]] §3.1 pp.31–50"]', "---", "", "# 光线", "", "## Definition", "", "光沿直线传播。", ""].join("\n"),
  );
  concept(
    "040-stored",
    "存库页",
    ["---", "sources: []", "---", "", "# 存库页", "", "## Definition", "", "存过库但没有页码。", ""].join("\n"),
  );
  concept(
    "050-linked",
    "链到课的页",
    ["---", "sources: []", "---", "", "# 链到课的页", "", "## Definition", "", "见 [[courses/orbits|轨道力学]]。", ""].join("\n"),
  );
  concept(
    "060-other",
    "别的来源",
    ["---", 'sources: ["[[knowledge/sources/other-source]] pp.1–2"]', "---", "", "# 别的来源", "", "## Definition", "", "别的来源的旧页。", ""].join("\n"),
  );
});

afterEach(() => {
  process.env.XUEGEN_HOME = originalHome;
  if (originalToday === undefined) delete process.env.XUEGEN_TODAY;
  else process.env.XUEGEN_TODAY = originalToday;
  rmSync(base, { recursive: true, force: true });
});

describe("canvas.fromCoursePreview / canvas.fromCourse", () => {
  it("creates a canvas from a course, supplements only new pages, backs up, and never re-adds a deleted card", async () => {
    const preview0 = await handleDataRequest({
      kind: "canvas.fromCoursePreview",
      subject: "astronomy",
      today: "2026-12-22",
    });
    expect(preview0.ok).toBe(true);
    if (!preview0.ok) return;
    expect(preview0.data).toEqual({
      course: "orbits",
      canvasId: null,
      total: 5,
      missing: 5,
    } satisfies CanvasFromCoursePreviewResult);

    const beforeCourse = readFileSync(join(vault, "wiki/courses/orbits.md"), "utf8");
    const created = await handleDataRequest({
      kind: "canvas.fromCourse",
      subject: "astronomy",
      today: "2026-12-22",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const createdData = created.data as CanvasFromCourseResult;
    expect(createdData).toMatchObject({ title: "轨道力学", created: true, added: 5, total: 5 });
    const canvasFile = join(vault, "wiki/canvases", `${createdData.canvasId}.canvas`);
    const doc = JSON.parse(readFileSync(canvasFile, "utf8")) as CanvasDoc;
    expect(doc.xuegen.subject).toBe("astronomy");
    expect(doc.xuegen.title).toBe("轨道力学");
    expect(doc.xuegen.placed).toHaveLength(5);
    const concepts = doc.nodes.filter((node) => node.xuegen.kind === "concept");
    expect(concepts).toHaveLength(5);
    expect(concepts.every((node) => node.type === "file" && node.text === undefined)).toBe(true);
    expect(concepts.every((node) => typeof node.file === "string" && node.file.startsWith("wiki/knowledge/concepts/"))).toBe(true);
    expect(concepts.find((node) => node.xuegen.title === "落体")?.xuegen).toMatchObject({
      chapter: "Ch2",
      section: "§2.1",
      material: expect.any(String),
      sections: [expect.any(String)],
    });
    expect(doc.nodes.some((node) => node.xuegen.kind === "material")).toBe(true);
    expect(readFileSync(join(vault, "wiki/courses/orbits.md"), "utf8")).toBe(beforeCourse);

    const removed = concepts.find((node) => node.xuegen.title === "存库页");
    const removedRes = await handleDataRequest({
      kind: "canvas.patch",
      id: createdData.canvasId,
      patch: { removeNodes: [removed?.id ?? ""] },
    });
    expect(removedRes.ok).toBe(true);

    put(
      "wiki/knowledge/concepts/astronomy/080-new.md",
      ["---", 'sources: ["[[knowledge/sources/stars-source]] §2.1 pp.12–14"]', "---", "", "# 新页", "", "## Definition", "", "新学的。", ""].join("\n"),
    );
    const preview1 = await handleDataRequest({
      kind: "canvas.fromCoursePreview",
      subject: "astronomy",
      today: "2026-12-22",
    });
    expect(preview1.ok).toBe(true);
    if (preview1.ok) {
      expect(preview1.data).toEqual({
        course: "orbits",
        canvasId: createdData.canvasId,
        total: 6,
        missing: 1,
      } satisfies CanvasFromCoursePreviewResult);
    }
    const beforeSupplement = readFileSync(canvasFile, "utf8");
    const supplemented = await handleDataRequest({
      kind: "canvas.fromCourse",
      subject: "astronomy",
      today: "2026-12-22",
    });
    expect(supplemented.ok).toBe(true);
    if (!supplemented.ok) return;
    expect(supplemented.data).toEqual({
      canvasId: createdData.canvasId,
      title: "轨道力学",
      created: false,
      added: 1,
      total: 6,
    });
    const backupsDir = join(home, "backups", "canvases");
    const backups = readdirSync(backupsDir).filter((name) => name.startsWith(`${createdData.canvasId}-`));
    expect(backups).toHaveLength(1);
    expect(readFileSync(join(backupsDir, backups[0] as string), "utf8")).toBe(beforeSupplement);
    const after = JSON.parse(readFileSync(canvasFile, "utf8")) as CanvasDoc;
    expect(after.nodes.filter((node) => node.xuegen.kind === "concept")).toHaveLength(5);
    expect(after.nodes.some((node) => node.xuegen.title === "存库页")).toBe(false);
    expect(after.nodes.some((node) => node.xuegen.title === "新页")).toBe(true);
    expect(after.nodes.every((node) => node.xuegen.kind !== "concept" || node.text === undefined)).toBe(true);

    const beforeSecond = readFileSync(canvasFile, "utf8");
    const second = await handleDataRequest({
      kind: "canvas.fromCourse",
      subject: "astronomy",
      today: "2026-12-22",
    });
    expect(second.ok).toBe(true);
    if (second.ok) expect((second.data as CanvasFromCourseResult).added).toBe(0);
    expect(readFileSync(canvasFile, "utf8")).toBe(beforeSecond);
    expect(existsSync(join(vault, "wiki/canvases", `${createdData.canvasId}.canvas`))).toBe(true);
  });

  it("works for a course without a book, without a material card", async () => {
    put("wiki/subjects/cooking.md", "# 烹饪\n\n## Courses\n- [[courses/knife]]\n");
    put(
      "wiki/courses/knife.md",
      [
        "# 刀工",
        "",
        "## Learning Record",
        "",
        "### 2026-12-01-01（收课：D1 · 切丝）",
        "",
        "- 完成：D1",
        "- 存库：[[knowledge/concepts/cooking/010-slice|切丝]]",
        "",
      ].join("\n"),
    );
    put(
      "wiki/knowledge/concepts/cooking/010-slice.md",
      ["---", "sources: []", "---", "", "# 切丝", "", "## Definition", "", "把食材切成细丝。", ""].join("\n"),
    );
    const preview = await handleDataRequest({
      kind: "canvas.fromCoursePreview",
      subject: "cooking",
      today: "2026-12-22",
    });
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      expect(preview.data).toEqual({ course: "knife", canvasId: null, total: 1, missing: 1 });
    }
    const created = await handleDataRequest({
      kind: "canvas.fromCourse",
      subject: "cooking",
      today: "2026-12-22",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const data = created.data as CanvasFromCourseResult;
    expect(data).toMatchObject({ title: "刀工", created: true, added: 1, total: 1 });
    const doc = JSON.parse(
      readFileSync(join(vault, "wiki/canvases", `${data.canvasId}.canvas`), "utf8"),
    ) as CanvasDoc;
    expect(doc.xuegen.subject).toBe("cooking");
    expect(doc.nodes.some((node) => node.xuegen.kind === "material")).toBe(false);
    expect(doc.nodes.some((node) => node.xuegen.kind === "note" && node.text === "总览")).toBe(true);
    expect(doc.nodes.find((node) => node.xuegen.kind === "concept")?.xuegen).toMatchObject({
      course: "knife",
      chapter: null,
      section: null,
    });
  });

  it("marks fromCourse as a canvas write and preview as read-only", () => {
    expect(writesVault("canvas.fromCourse")).toBe(true);
    expect(writesVault("canvas.fromCoursePreview")).toBe(false);
  });
});
