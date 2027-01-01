import { describe, expect, it, vi } from "vitest";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import {
  groupSidebar,
  suggestAreas,
  trashItem,
  type SidebarLayout,
} from "@shared/sidebar-layout.js";
import { buildCanvasList, filterCanvasList } from "./canvas-list.js";
import { buildFolders, type DomainSource, type Folder } from "./folders.js";

function canvas(id: string, over: Partial<CanvasListItem> = {}): CanvasListItem {
  const updated = over.updated ?? "2026-12-20T09:00:00.000Z";
  return {
    id,
    title: id,
    subject: null,
    type: "note",
    created: "2026-12-01T00:00:00.000Z",
    updated,
    worked: updated,
    nodes: 0,
    ...over,
  };
}

function folder(key: string, name: string, over: Partial<Folder> = {}): Folder {
  return { key, name, custom: false, rows: [], today: null, dot: "none", waiting: false, ...over };
}

function courseSession(file: string, slug: string, title: string) {
  return { file, time: "10:00", kind: "course" as const, slug, tag: "课", title, count: 1, question: null, current: false };
}

function freeSession(file: string, title: string) {
  return { file, time: "09:00", kind: "free" as const, slug: null, tag: "自由", title, count: 1, question: null, current: false };
}

function domainSource(domains: { id: string; title: string; courses?: string[] }[]): DomainSource {
  return { domains, open: vi.fn() };
}

describe("在回收站的科目", () => {
  const layout: SidebarLayout = trashItem(
    {
      version: 1,
      pins: [],
      areas: [{ id: "a", name: "甲领域", items: ["subject:alpha", "subject:beta", "canvas:own"] }],
      loose: [],
    },
    { key: "subject:alpha", at: "2027-01-01T00:00:00.000Z" },
  );

  it("科目和它的主画布不出现，同一科第二张画布还在；旧对话不进「其他」；搜索搜不到", () => {
    const folders = buildFolders({
      groups: [
        {
          date: "2026-12-20",
          label: "12-20",
          rows: [
            courseSession("a1", "alpha-course", "D1 甲第一课"),
            freeSession("free1", "其他对话"),
          ],
        },
      ],
      courses: [],
      courseRows: [{ slug: "alpha-course", label: "甲学科（甲版）" }],
      domains: domainSource([
        { id: "alpha", title: "甲学科", courses: ["alpha-course"] },
        { id: "beta", title: "乙学科" },
      ]),
      custom: [],
      canvasSubjects: ["beta"],
      layout,
    });
    expect(folders.find((item) => item.key === "subject:alpha")?.rows.map((item) => item.file)).toEqual(["a1"]);
    expect(folders.find((item) => item.key === "other")?.rows.map((item) => item.file)).toEqual(["free1"]);
    const canvases = [
      canvas("alpha-home", { title: "甲主画布", subject: "alpha", type: "book", home: true, created: "2026-12-01T00:00:00.000Z" }),
      canvas("alpha-second", { title: "甲第二张", subject: "alpha", type: "note" }),
      canvas("beta-home", { title: "乙主画布", subject: "beta", type: "book", home: true }),
      canvas("own", { title: "自己的画布" }),
    ];
    const entries = buildCanvasList({ canvases, folders, subjectsReady: true, layout });
    const keys = entries.map((entry) => entry.key);
    expect(keys).not.toContain("subject:alpha");
    expect(keys).not.toContain("canvas:alpha-home");
    expect(keys).toContain("canvas:alpha-second");
    expect(keys).toContain("subject:beta");
    expect(keys).toContain("canvas:own");
    expect(entries.some((entry) => entry.chats.some((chat) => chat.file === "a1"))).toBe(false);
    expect(entries.find((entry) => entry.key === "canvas:alpha-second")?.open).toBe("canvas");
    expect(filterCanvasList(entries, "甲学科", "没有标题")).toEqual([]);
    expect(filterCanvasList(entries, "甲第一课", "没有标题")).toEqual([]);
    expect(filterCanvasList(entries, "自己的画布", "没有标题").map((item) => item.entry.key)).toEqual(["canvas:own"]);
    const grouped = groupSidebar(entries, layout);
    const groupedKeys = [
      ...grouped.pins.map((item) => item.entry.key),
      ...grouped.areas.flatMap((area) => area.entries.map((entry) => entry.key)),
      ...grouped.loose.map((entry) => entry.key),
    ];
    expect(groupedKeys).not.toContain("subject:alpha");
    expect(groupedKeys).toContain("canvas:alpha-second");
    expect(groupedKeys).toContain("subject:beta");
  });

  it("groupSidebar 直接拿到科目项也藏起来，同一科别的画布照旧；suggestAreas 不收它", () => {
    const entries = [
      { key: "subject:alpha", subjectId: "alpha" },
      { key: "canvas:alpha-second", subjectId: "alpha" },
      { key: "subject:beta", subjectId: "beta" },
      { key: "subject:gamma", subjectId: "gamma" },
    ];
    const grouped = groupSidebar(entries, layout);
    const groupedKeys = [
      ...grouped.areas.flatMap((area) => area.entries.map((entry) => entry.key)),
      ...grouped.loose.map((entry) => entry.key),
    ];
    expect(groupedKeys).not.toContain("subject:alpha");
    expect(groupedKeys).toContain("canvas:alpha-second");
    expect(groupedKeys).toContain("subject:beta");
    const looseLayout = trashItem(
      { version: 1, pins: [], areas: [], loose: ["subject:alpha", "subject:beta", "subject:gamma"] },
      { key: "subject:alpha", at: "t" },
    );
    const suggested = suggestAreas(
      entries,
      { alpha: "A 数学", beta: "A 数学", gamma: "B 系统" },
      looseLayout,
    );
    expect(suggested.flatMap((area) => area.items)).toEqual(["subject:beta", "subject:gamma"]);
  });

  it("恢复后科目和主画布回到原来的领域和位置", () => {
    const folders = [folder("subject:alpha", "甲学科"), folder("subject:beta", "乙学科")];
    const canvases = [
      canvas("alpha-home", { title: "甲主画布", subject: "alpha", type: "book", home: true }),
      canvas("beta-home", { title: "乙主画布", subject: "beta", type: "book", home: true }),
    ];
    const trashedEntries = buildCanvasList({ canvases, folders, subjectsReady: true, layout });
    expect(trashedEntries.map((entry) => entry.key)).toEqual(["subject:beta"]);
    const restored: SidebarLayout = { version: 1, pins: layout.pins, areas: layout.areas, loose: layout.loose };
    const entries = buildCanvasList({ canvases, folders, subjectsReady: true, layout: restored });
    const grouped = groupSidebar(entries, restored);
    expect(grouped.areas[0]?.entries.map((entry) => entry.key)).toEqual(["subject:alpha", "subject:beta"]);
  });
});
