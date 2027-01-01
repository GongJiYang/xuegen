import { describe, expect, it, vi } from "vitest";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { deleteArea, type SidebarLayout } from "@shared/sidebar-layout.js";
import {
  buildFolders,
  type CustomFolder,
  type DomainSource,
  type Folder,
  type FolderRow,
  type FolderToday,
} from "./folders.js";
import {
  agoLabel,
  buildCanvasList,
  filterCanvasList,
  selectedEntryKey,
  type SidebarEntry,
} from "./canvas-list.js";
import { navStrings } from "./strings.js";
import { entryTitle } from "./entry-title.js";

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
  return {
    key,
    name,
    custom: false,
    rows: [],
    today: null,
    dot: "none",
    waiting: false,
    ...over,
  };
}

function row(file: string, over: Partial<FolderRow> = {}): FolderRow {
  return {
    file,
    title: file,
    time: "09:00",
    current: false,
    lesson: null,
    date: "12-20",
    day: "2026-12-20",
    topic: "",
    busy: false,
    ...over,
  };
}

function todayRow(over: Partial<FolderToday> = {}): FolderToday {
  return {
    label: "D1",
    full: "课 D1",
    topic: "",
    busy: false,
    active: false,
    started: false,
    when: "today",
    open: vi.fn(),
    ...over,
  };
}

function entry(key: string, over: Partial<SidebarEntry> = {}): SidebarEntry {
  return {
    key,
    type: "note",
    name: key,
    canvasId: null,
    subjectId: null,
    broken: false,
    usedAt: null,
    today: false,
    waiting: null,
    busy: false,
    chats: [],
    open: "canvas",
    isChat: false,
    ...over,
  };
}

function courseSession(file: string, time: string, slug: string, title: string) {
  return {
    file,
    time,
    kind: "course" as const,
    slug,
    tag: "课",
    title,
    count: 1,
    question: null,
    current: false,
  };
}

function bookSession(file: string, time: string, slug: string, title: string) {
  return {
    file,
    time,
    kind: "book" as const,
    slug,
    tag: "书",
    title,
    count: 1,
    question: null,
    current: false,
  };
}

function freeSession(file: string, time: string, title: string) {
  return {
    file,
    time,
    kind: "free" as const,
    slug: null,
    tag: "自由",
    title,
    count: 1,
    question: null,
    current: false,
  };
}

function controlSession(file: string, time: string, title: string) {
  return {
    file,
    time,
    kind: "control" as const,
    slug: null,
    tag: "总控",
    title,
    count: 1,
    question: null,
    current: false,
  };
}

function domainSession(file: string, time: string, slug: string, title: string) {
  return {
    file,
    time,
    kind: "domain" as const,
    slug,
    tag: "问领域",
    title,
    count: 1,
    question: null,
    current: false,
  };
}

function domainSource(
  domains: { id: string; title: string; courses?: string[] }[],
): DomainSource {
  return { domains, open: vi.fn() };
}

describe("buildCanvasList 合并列表", () => {
  it("一科有科目画布、12 条上课对话和 2 条书的对话：合出一项，14 条都在，新的在前", () => {
    const courseRows = Array.from({ length: 12 }, (_, index) =>
      courseSession(
        `c${12 - index}`,
        "10:00",
        "alpha-course",
        `D${12 - index} 第${12 - index}节`,
      ),
    );
    const bookRows = [
      bookSession("b2", "11:00", "book-alpha", "书的对话二"),
      bookSession("b1", "09:00", "book-alpha", "书的对话一"),
    ];
    const groups = [
      {
        date: "2026-12-20",
        label: "12-20",
        rows: [courseRows[0]!, bookRows[0]!, courseRows[1]!, bookRows[1]!, courseRows[2]!],
      },
      { date: "2026-12-19", label: "12-19", rows: courseRows.slice(3, 8) },
      { date: "2026-12-18", label: "12-18", rows: courseRows.slice(8, 12) },
    ];
    const folders = buildFolders({
      groups,
      courses: [],
      courseRows: [{ slug: "alpha-course", label: "甲学科（甲版）" }],
      domains: domainSource([{ id: "alpha", title: "甲学科", courses: ["alpha-course"] }]),
      custom: [],
      bookSubjects: { "book-alpha": "alpha" },
    });
    const entries = buildCanvasList({
      canvases: [
        canvas("cv-alpha", {
          title: "甲的画布",
          subject: "alpha",
          type: "note",
          home: true,
          updated: "2026-12-01T00:00:00.000Z",
        }),
      ],
      folders,
      subjectsReady: true,
    });
    expect(entries).toHaveLength(1);
    const found = entries[0]!;
    expect(found.key).toBe("subject:alpha");
    expect(found.name).toBe("甲学科");
    expect(found.canvasId).toBe("cv-alpha");
    expect(found.type).toBe("note");
    expect(found.open).toBe("subject");
    expect(found.chats.map((chat) => chat.file)).toEqual([
      "c12",
      "b2",
      "c11",
      "b1",
      "c10",
      "c9",
      "c8",
      "c7",
      "c6",
      "c5",
      "c4",
      "c3",
      "c2",
      "c1",
    ]);
    expect(found.chats.find((chat) => chat.file === "c12")?.day).toBe("2026-12-20");
    expect(found.chats.find((chat) => chat.file === "c1")?.day).toBe("2026-12-18");
    expect(found.usedAt).toBe(new Date(2026, 11, 20, 11, 0).getTime());
  });

  it("科目没有画布但有对话、或只有今天有课：都在列表里，canvasId 是 null", () => {
    const folders = buildFolders({
      groups: [
        {
          date: "2026-12-19",
          label: "12-19",
          rows: [courseSession("beta1", "09:00", "beta-course", "D1 第一节")],
        },
      ],
      courses: [{ key: "course:gamma-course", label: "丙学科 D1", active: false, busy: false, open: vi.fn() }],
      courseRows: [
        { slug: "beta-course", label: "乙学科（乙版）" },
        { slug: "gamma-course", label: "丙学科（丙版）" },
      ],
      domains: domainSource([
        { id: "beta", title: "乙学科", courses: ["beta-course"] },
        { id: "gamma", title: "丙学科", courses: ["gamma-course"] },
      ]),
      custom: [],
      pending: { beta1: "等你答" },
      busyFiles: ["beta1"],
      today: "2026-12-19",
    });
    const entries = buildCanvasList({ canvases: [], folders, subjectsReady: true });
    const beta = entries.find((item) => item.key === "subject:beta");
    const gamma = entries.find((item) => item.key === "subject:gamma");
    expect(beta).toMatchObject({
      canvasId: null,
      type: "book",
      open: "subject",
      waiting: "beta1",
      busy: true,
      today: false,
    });
    expect(beta?.usedAt).toBe(new Date(2026, 11, 19, 9, 0).getTime());
    expect(gamma).toMatchObject({
      canvasId: null,
      type: "book",
      open: "subject",
      waiting: null,
      busy: false,
      today: true,
    });
    expect(gamma?.usedAt).toBeNull();
  });

  it("不丢东西：每条对话正好出现一次，每张画布正好出现一次", () => {
    const custom: CustomFolder[] = [{ id: "f1", name: "自建", files: ["custom1"] }];
    const folders = buildFolders({
      groups: [
        {
          date: "2026-12-20",
          label: "今天",
          rows: [
            courseSession("a1", "10:00", "alpha-course", "D1 甲"),
            bookSession("b1", "09:30", "book-alpha", "甲的书"),
            freeSession("custom1", "09:00", "自建里的"),
            freeSession("other1", "08:30", "其他一"),
            domainSession("dom1", "08:00", "alpha", "领域问答"),
            controlSession("ctrl-today", "07:30", "今日简报"),
          ],
        },
        {
          date: "2026-12-19",
          label: "昨天",
          rows: [
            courseSession("co1", "10:00", "orphan-course", "D2 无科目"),
            bookSession("b-beta", "09:30", "book-beta", "乙的书"),
            controlSession("ctrl-old", "09:00", "往日简报"),
            freeSession("other2", "08:30", "其他二"),
          ],
        },
      ],
      courses: [],
      courseRows: [
        { slug: "alpha-course", label: "甲学科（甲版）" },
        { slug: "orphan-course", label: "孤立课程" },
      ],
      domains: domainSource([
        { id: "alpha", title: "甲学科", courses: ["alpha-course"] },
        { id: "beta", title: "乙学科" },
      ]),
      custom,
      bookSubjects: { "book-alpha": "alpha", "book-beta": "beta" },
    });
    const canvases = [
      canvas("own", { title: "自己的画布", updated: "2026-12-20T09:00:00.000Z" }),
      canvas("alpha-home", {
        title: "甲画布",
        subject: "alpha",
        type: "book",
        home: true,
        created: "2026-12-01T00:00:00.000Z",
        updated: "2026-12-02T00:00:00.000Z",
      }),
      canvas("alpha-extra", {
        title: "甲多出来",
        subject: "alpha",
        home: true,
        created: "2026-12-05T00:00:00.000Z",
        updated: "2026-12-06T00:00:00.000Z",
      }),
      canvas("alpha-broken", {
        title: "甲坏",
        subject: "alpha",
        home: true,
        broken: true,
        created: "2026-11-01T00:00:00.000Z",
        updated: "2026-11-02T00:00:00.000Z",
      }),
      canvas("orphan-home", {
        title: "没科目的科目画布",
        subject: "gone",
        home: true,
        updated: "2026-12-03T00:00:00.000Z",
      }),
      canvas("alpha-note", {
        title: "甲笔记",
        subject: "alpha",
        type: "note",
        updated: "2026-12-04T00:00:00.000Z",
      }),
    ];
    const entries = buildCanvasList({ canvases, folders, subjectsReady: true });
    const keys = entries.map((item) => item.key);
    expect(keys).toContain("subject:alpha");
    expect(keys).toContain("subject:beta");
    expect(keys).toContain("course:orphan-course");
    expect(keys).toContain("canvas:own");
    expect(keys).toContain("canvas:alpha-extra");
    expect(keys).toContain("canvas:alpha-broken");
    expect(keys).toContain("canvas:orphan-home");
    expect(keys).toContain("canvas:alpha-note");
    expect(keys.some((key) => key.startsWith("custom:"))).toBe(false);
    expect(keys).not.toContain("past-control");
    expect(keys).not.toContain("other");

    const expectedChats = folders
      .filter((item) => item.key.startsWith("subject:") || item.key.startsWith("course:"))
      .flatMap((item) => item.rows.map((chat) => chat.file))
      .sort();
    const actualChats = entries.flatMap((item) => item.chats.map((chat) => chat.file)).sort();
    expect(actualChats).toEqual(expectedChats);
    for (const file of expectedChats) {
      expect(actualChats.filter((chat) => chat === file)).toHaveLength(1);
    }

    const actualCanvases = entries
      .flatMap((item) => (item.canvasId === null ? [] : [item.canvasId]))
      .sort();
    const expectedCanvases = canvases.map((item) => item.id).sort();
    expect(actualCanvases).toEqual(expectedCanvases);
    for (const id of expectedCanvases) {
      expect(actualCanvases.filter((item) => item === id)).toHaveLength(1);
    }

    const notReady = buildCanvasList({ canvases, folders, subjectsReady: false });
    expect(notReady.some((item) => item.key === "canvas:alpha-home")).toBe(false);
    expect(notReady.some((item) => item.key === "canvas:orphan-home")).toBe(false);
    expect(notReady.find((item) => item.key === "subject:alpha")?.canvasId).toBe("alpha-home");
  });

  it("科目删了科目画布还在；同一科两张科目画布；坏文件；没有画布；没有科目", () => {
    const gone = buildCanvasList({
      canvases: [canvas("gone-home", { subject: "gone", home: true })],
      folders: [],
      subjectsReady: true,
    });
    expect(gone.map((item) => item.key)).toEqual(["canvas:gone-home"]);
    expect(gone[0]).toMatchObject({ open: "canvas", subjectId: "gone", broken: false });

    const twoHomes = buildCanvasList({
      canvases: [
        canvas("early", {
          subject: "alpha",
          home: true,
          type: "book",
          created: "2026-01-01T00:00:00.000Z",
        }),
        canvas("late", {
          subject: "alpha",
          home: true,
          created: "2026-02-01T00:00:00.000Z",
        }),
        canvas("broken", {
          subject: "alpha",
          home: true,
          broken: true,
          created: "2025-01-01T00:00:00.000Z",
        }),
      ],
      folders: [folder("subject:alpha", "甲学科")],
      subjectsReady: true,
    });
    expect(twoHomes.find((item) => item.key === "subject:alpha")).toMatchObject({
      canvasId: "early",
      type: "book",
      open: "subject",
    });
    expect(twoHomes.find((item) => item.key === "canvas:late")?.open).toBe("canvas");
    expect(twoHomes.find((item) => item.key === "canvas:broken")?.broken).toBe(true);

    const brokenOwn = buildCanvasList({
      canvases: [canvas("broken-own", { title: "坏", type: "book", broken: true, updated: "bad" })],
      folders: [],
      subjectsReady: true,
    });
    expect(brokenOwn[0]).toMatchObject({ key: "canvas:broken-own", broken: true, type: "book", usedAt: null });

    const noCanvas = buildCanvasList({
      canvases: [],
      folders: [folder("subject:alpha", "甲学科", { rows: [row("a1")] })],
      subjectsReady: true,
    });
    expect(noCanvas).toHaveLength(1);
    expect(noCanvas[0]).toMatchObject({ key: "subject:alpha", canvasId: null, type: "book" });

    const noSubject = buildCanvasList({
      canvases: [canvas("own")],
      folders: [],
      subjectsReady: true,
    });
    expect(noSubject.map((item) => item.key)).toEqual(["canvas:own"]);
    expect(buildCanvasList({ canvases: [], folders: [], subjectsReady: true })).toEqual([]);
  });

  it("没连上科目的课程文件夹：有课开课、只有对话开对话、都没有 none；等答取最新，今天在忙也算忙", () => {
    const entries = buildCanvasList({
      canvases: [],
      folders: [
        folder("course:lesson", "有课", { today: todayRow(), dot: "today", rows: [row("l1")] }),
        folder("course:chat", "只有对话", { rows: [row("ch1")] }),
        folder("course:none", "什么都没有"),
        folder("course:busy", "今天在忙", { today: todayRow({ busy: true }) }),
        folder("subject:wait", "等待", {
          rows: [
            row("old", { day: "2026-12-18", waiting: true }),
            row("new", { day: "2026-12-20", waiting: true }),
          ],
        }),
      ],
      subjectsReady: true,
    });
    expect(entries.find((item) => item.key === "course:lesson")).toMatchObject({
      type: "book",
      open: "lesson",
      today: true,
      busy: false,
    });
    expect(entries.find((item) => item.key === "course:chat")).toMatchObject({
      type: "book",
      open: "chat",
      today: false,
    });
    expect(entries.find((item) => item.key === "course:none")).toMatchObject({
      type: "book",
      open: "none",
    });
    expect(entries.find((item) => item.key === "course:busy")?.busy).toBe(true);
    expect(entries.find((item) => item.key === "subject:wait")?.waiting).toBe("new");
  });

  it("排序：没有文件时按原来那套（今天有课在前、最近用过的在前、名字）；有文件后按文件", () => {
    const canvases = [
      canvas("three", { title: "X 三天前", created: "2026-12-01T00:00:00.000Z", updated: "2026-12-28T09:00:00.000Z" }),
      canvas("bad", { title: "A 坏时间", created: "2026-12-30T00:00:00.000Z", updated: "not a date" }),
      canvas("tie-z", { title: "B 同名", created: "2026-12-27T09:00:00.000Z", updated: "2026-12-27T09:00:00.000Z" }),
      canvas("tie-a", { title: "B 同名", created: "2026-12-27T09:00:00.000Z", updated: "2026-12-27T09:00:00.000Z" }),
    ];
    const folders = [
      folder("subject:today", "Z 今天", { dot: "today" }),
      folder("subject:yesterday", "Y 昨天", {
        rows: [row("y1", { day: "2026-12-30", time: "09:00" })],
      }),
      folder("subject:bad", "坏时间", {
        rows: [row("bad-row", { day: "2026-13-40", time: "99:99" })],
      }),
    ];
    const fallback = buildCanvasList({ canvases, folders, subjectsReady: true });
    expect(fallback.slice(0, 5).map((item) => item.key)).toEqual([
      "subject:today",
      "subject:yesterday",
      "canvas:three",
      "canvas:tie-a",
      "canvas:tie-z",
    ]);
    expect(fallback.find((item) => item.key === "subject:yesterday")?.usedAt).toBe(
      new Date(2026, 11, 30, 9, 0).getTime(),
    );
    expect(fallback.slice(5).map((item) => item.key).sort()).toEqual(["canvas:bad", "subject:bad"]);
    expect(fallback.slice(5).every((item) => item.usedAt === null)).toBe(true);

    const layout = {
      version: 1 as const,
      pins: [],
      areas: [],
      loose: ["subject:bad", "canvas:tie-z", "subject:yesterday", "canvas:three", "canvas:tie-a", "canvas:bad", "subject:today"],
    };
    const ordered = buildCanvasList({ canvases, folders, subjectsReady: true, layout });
    expect(ordered.map((item) => item.key)).toEqual(layout.loose);
    const later = buildCanvasList({
      canvases: canvases.map((item) => ({
        ...item,
        updated: "2027-01-01T00:00:00.000Z",
        worked: "2027-01-01T00:00:00.000Z",
      })),
      folders: folders.map((item) => ({ ...item, dot: item.key === "subject:bad" ? "today" as const : "none" as const })),
      subjectsReady: true,
      layout,
    });
    expect(later.map((item) => item.key)).toEqual(layout.loose);
  });

  it("科目删了画布还在用原来科目的位置；移到回收站再恢复回原位；文件里没有的项不丢", () => {
    const layout = {
      version: 1 as const,
      pins: [],
      areas: [],
      loose: ["canvas:top", "subject:math", "canvas:bottom", "canvas:gone"],
    };
    const home = canvas("math-home", { subject: "math", home: true, title: "数学" });
    const entries = buildCanvasList({
      canvases: [canvas("bottom"), home, canvas("top")],
      folders: [],
      subjectsReady: true,
      layout,
    });
    expect(entries.map((item) => item.key)).toEqual(["canvas:top", "canvas:math-home", "canvas:bottom"]);
    const without = buildCanvasList({
      canvases: [canvas("top"), home],
      folders: [],
      subjectsReady: true,
      layout,
    });
    expect(without.map((item) => item.key)).toEqual(["canvas:top", "canvas:math-home"]);
    const restored = buildCanvasList({
      canvases: [canvas("top"), home, canvas("bottom")],
      folders: [],
      subjectsReady: true,
      layout,
    });
    expect(restored.map((item) => item.key)).toEqual(["canvas:top", "canvas:math-home", "canvas:bottom"]);
  });

  it("科目还没读完时不列课程项；读失败当作读完，旧对话仍找得到", () => {
    const folders = [
      folder("course:old", "Old", { rows: [row("old1", { title: "旧对话" })] }),
    ];
    expect(buildCanvasList({ canvases: [], folders, subjectsReady: false })).toEqual([]);
    const ready = buildCanvasList({ canvases: [], folders, subjectsReady: true });
    expect(ready.map((item) => item.key)).toEqual(["course:old"]);
    expect(ready[0]?.chats.map((chat) => chat.file)).toEqual(["old1"]);
  });
});


  it("第一次点开科目建出的画布 worked 是空的：列表时间只看对话，没有对话就是空", () => {
    const withChat = buildCanvasList({
      canvases: [canvas("home-a", { subject: "alpha", home: true, worked: "" })],
      folders: [
        folder("subject:alpha", "甲学科", {
          rows: [
            row("a1", { day: "2026-12-19", time: "09:00" }),
            row("a2", { day: "2026-12-20", time: "10:30" }),
          ],
        }),
      ],
      subjectsReady: true,
    });
    expect(withChat.find((item) => item.key === "subject:alpha")?.usedAt).toBe(
      new Date(2026, 11, 20, 10, 30).getTime(),
    );
    const noChat = buildCanvasList({
      canvases: [canvas("home-b", { subject: "beta", home: true, worked: "" })],
      folders: [folder("subject:beta", "乙学科")],
      subjectsReady: true,
    });
    expect(noChat.find((item) => item.key === "subject:beta")?.usedAt).toBeNull();
  });

describe("selectedEntryKey 选中", () => {
  const entries = [
    entry("subject:alpha", {
      canvasId: "cv-alpha",
      subjectId: "alpha",
      open: "subject",
      chats: [row("old"), row("cur", { current: true })],
    }),
    entry("canvas:own", { canvasId: "own", open: "canvas" }),
    entry("course:ctm", { open: "chat", chats: [row("c1")] }),
  ];

  it("画布页、科目资料页、看旧对话各选中一项", () => {
    expect(selectedEntryKey({ entries, page: "canvas", canvasId: "cv-alpha", subjectId: null })).toBe(
      "subject:alpha",
    );
    expect(selectedEntryKey({ entries, page: "canvas", canvasId: "own", subjectId: null })).toBe(
      "canvas:own",
    );
    expect(selectedEntryKey({ entries, page: "canvas", canvasId: "missing", subjectId: null })).toBeNull();
    expect(selectedEntryKey({ entries, page: "canvas", canvasId: null, subjectId: null })).toBeNull();
    expect(selectedEntryKey({ entries, page: "subject", canvasId: null, subjectId: "alpha" })).toBe(
      "subject:alpha",
    );
    expect(selectedEntryKey({ entries, page: "subject", canvasId: null, subjectId: "missing" })).toBeNull();
    expect(selectedEntryKey({ entries, page: "subject", canvasId: null, subjectId: null })).toBeNull();
    expect(selectedEntryKey({ entries, page: "session", canvasId: null, subjectId: null })).toBe(
      "subject:alpha",
    );
  });

  it("总控、计划本等其他页得到 null", () => {
    const noCurrent = entries.map((item) => ({
      ...item,
      chats: item.chats.map((chat) => ({ ...chat, current: false })),
    }));
    expect(selectedEntryKey({ entries: noCurrent, page: "session", canvasId: null, subjectId: null })).toBeNull();
    for (const page of ["planbook", "map", "shelf", "routine", "trash", "learning"] as const) {
      expect(selectedEntryKey({ entries, page, canvasId: null, subjectId: null })).toBeNull();
    }
  });
});

describe("agoLabel 多久以前", () => {
  const now = new Date(2026, 11, 31, 15, 0, 0).getTime();

  it("刚刚、分钟、小时、昨天、天、月、年、将来、null", () => {
    expect(agoLabel(null, now)).toBe("");
    expect(agoLabel(now + 60_000, now)).toBe(navStrings.agoJustNow);
    expect(agoLabel(now - 59_000, now)).toBe("刚刚");
    expect(agoLabel(now - 60_000, now)).toBe("1 分钟");
    expect(agoLabel(now - 59 * 60_000, now)).toBe("59 分钟");
    expect(agoLabel(now - 3_600_000, now)).toBe("1 小时");
    expect(agoLabel(new Date(2026, 11, 31, 9, 0, 0).getTime(), now)).toBe("6 小时");
    const midnight = new Date(2026, 11, 31, 0, 1, 0).getTime();
    expect(agoLabel(new Date(2026, 11, 30, 23, 59, 0).getTime(), midnight)).toBe("昨天");
    expect(agoLabel(new Date(2026, 11, 2, 15, 0, 0).getTime(), now)).toBe("29 天");
    expect(agoLabel(new Date(2026, 0, 31, 15, 0, 0).getTime(), now)).toBe("11 个月");
    expect(agoLabel(new Date(2024, 11, 31, 15, 0, 0).getTime(), now)).toBe("2 年");
  });
});

describe("filterCanvasList 搜索", () => {
  const alpha = entry("subject:alpha", {
    name: "Linear Algebra",
    chats: [row("a1", { title: "矩阵笔记" }), row("a2", { title: "Eigenvalues" })],
  });
  const beta = entry("subject:beta", {
    name: "",
    chats: [row("b1", { title: "线性代数练习" })],
  });
  const gamma = entry("subject:gamma", { name: "概率论" });
  const delta = entry("subject:delta", {
    name: "线性代数导论",
    chats: [row("d1", { title: "其他" }), row("d2", { title: "线性代数笔记" })],
  });
  const entries = [alpha, beta, gamma, delta];

  it("空查询原样返回，chats 给空数组", () => {
    const empty = filterCanvasList(entries, "", "未命名");
    expect(empty.map((item) => item.entry)).toEqual(entries);
    expect(empty.every((item) => item.chats.length === 0)).toBe(true);
    expect(filterCanvasList(entries, "   ", "未命名").map((item) => item.entry.key)).toEqual(
      entries.map((item) => item.key),
    );
  });

  it("按画布名、空标题占位、对话标题匹配，不分大小写", () => {
    expect(filterCanvasList(entries, "linear", "未命名").map((item) => item.entry.key)).toEqual([
      "subject:alpha",
    ]);
    expect(filterCanvasList(entries, "LINEAR", "未命名")[0]?.chats).toEqual([]);
    expect(filterCanvasList(entries, "未命名", "未命名").map((item) => item.entry.key)).toEqual([
      "subject:beta",
    ]);
    const eigen = filterCanvasList(entries, "EIGEN", "未命名");
    expect(eigen.map((item) => item.entry.key)).toEqual(["subject:alpha"]);
    expect(eigen[0]?.chats.map((chat) => chat.file)).toEqual(["a2"]);
    const found = filterCanvasList(entries, "线性", "未命名");
    expect(found.map((item) => item.entry.key)).toEqual(["subject:beta", "subject:delta"]);
    expect(found[0]?.chats.map((chat) => chat.file)).toEqual(["b1"]);
    expect(found[1]?.chats.map((chat) => chat.file)).toEqual(["d2"]);
    expect(filterCanvasList(entries, "概率", "未命名").map((item) => item.entry.key)).toEqual([
      "subject:gamma",
    ]);
    expect(filterCanvasList(entries, "没有这个", "未命名")).toEqual([]);
  });
});


describe("放进领域的对话 chat: 项", () => {
  const FILE = "/home/sessions/2026-12-20T09-00-00-000Z_calc1.jsonl";
  const CHAT_KEY = "chat:2026-12-20T09-00-00-000Z_calc1.jsonl";
  const groups = [
    {
      date: "2026-12-20",
      label: "今天",
      rows: [courseSession(FILE, "10:00", "alpha-course", "D1 甲")],
    },
  ];
  const layoutWithChat: SidebarLayout = {
    version: 1,
    pins: [],
    areas: [{ id: "a", name: "领域", items: [CHAT_KEY] }],
    loose: ["subject:alpha"],
  };
  const foldersOf = (extra: Record<string, unknown> = {}) =>
    buildFolders({
      groups,
      courses: [],
      courseRows: [{ slug: "alpha-course", label: "甲学科（甲版）" }],
      domains: domainSource([{ id: "alpha", title: "甲学科", courses: ["alpha-course"] }]),
      custom: [],
      ...extra,
    });

  it("buildFolders 先认领 chat: 键，科目里不再有；文件没了也不出错", () => {
    const claimed = foldersOf({ layout: layoutWithChat });
    expect(claimed.find((folder) => folder.key === CHAT_KEY)?.rows.map((item) => item.file)).toEqual([FILE]);
    expect(
      claimed
        .filter((folder) => folder.key !== CHAT_KEY)
        .flatMap((folder) => folder.rows.map((item) => item.file)),
    ).not.toContain(FILE);
    const missingLayout: SidebarLayout = {
      version: 1,
      pins: [],
      areas: [{ id: "a", name: "领域", items: ["chat:gone.jsonl"] }],
      loose: ["subject:alpha"],
    };
    const missing = foldersOf({ layout: missingLayout });
    expect(missing.some((folder) => folder.key === "chat:gone.jsonl")).toBe(false);
    expect(missing.find((folder) => folder.key === "subject:alpha")?.rows.map((item) => item.file)).toEqual([FILE]);
    expect(missingLayout.areas[0]?.items).toEqual(["chat:gone.jsonl"]);
  });

  it("buildCanvasList 对话自成一项只出现一次，open chat，上课对话写科目名；删掉领域留在未归类", () => {
    const folders = foldersOf();
    const entries = buildCanvasList({ canvases: [], folders, subjectsReady: true, layout: layoutWithChat });
    const chat = entries.find((item) => item.key === CHAT_KEY);
    expect(chat).toMatchObject({
      isChat: true,
      open: "chat",
      name: "甲学科 D1 · 甲",
      canvasId: null,
      subjectId: null,
      chats: [expect.objectContaining({ file: FILE })],
    });
    expect(entryTitle(chat!, folders.find((item) => item.key === CHAT_KEY))).toContain("12-20");
    const subject = entries.find((item) => item.key === "subject:alpha");
    expect(subject?.isChat).toBe(false);
    expect(subject?.chats.some((item) => item.file === FILE)).toBe(false);
    expect(entries.flatMap((item) => item.chats).filter((item) => item.file === FILE)).toHaveLength(1);

    const afterLayout = deleteArea(layoutWithChat, { id: "a" });
    const after = buildCanvasList({ canvases: [], folders, subjectsReady: true, layout: afterLayout });
    expect(after.filter((item) => item.isChat).map((item) => item.key)).toEqual([CHAT_KEY]);
    expect(afterLayout.loose).toEqual([CHAT_KEY, "subject:alpha"]);
    expect(after.find((item) => item.key === "subject:alpha")?.chats.map((item) => item.file)).toEqual([]);
  });


  it("上课的对话写科目名、课次和主题；没主题省 ·；科目取不到用课程短名；书和别的照旧用标题；搜索按这个名字搜得到", () => {
    const layout: SidebarLayout = {
      version: 1,
      pins: [],
      areas: [
        {
          id: "a",
          name: "考研",
          items: [
            "chat:c1.jsonl",
            "chat:c2.jsonl",
            "chat:b1.jsonl",
            "chat:f1.jsonl",
          ],
        },
      ],
      loose: ["subject:alpha"],
    };
    const folders = buildFolders({
      groups: [
        {
          date: "2026-12-20",
          label: "12-20",
          rows: [
            courseSession("c1.jsonl", "10:00", "alpha-course", "D1 甲"),
            courseSession("c2.jsonl", "09:00", "beta-course", "D2"),
            bookSession("b1.jsonl", "08:00", "book-alpha", "书的对话"),
            freeSession("f1.jsonl", "07:00", "随手一问"),
          ],
        },
      ],
      courses: [],
      courseRows: [
        { slug: "alpha-course", label: "甲学科（甲版）" },
        { slug: "beta-course", label: "乙学科（乙版）" },
      ],
      domains: domainSource([{ id: "alpha", title: "甲学科", courses: ["alpha-course"] }]),
      custom: [],
      today: "2026-12-21",
      layout,
    });
    const entries = buildCanvasList({ canvases: [], folders, subjectsReady: true, layout });
    const nameOf = (key: string): string | undefined => entries.find((item) => item.key === key)?.name;
    expect(nameOf("chat:c1.jsonl")).toBe("甲学科 D1 · 甲");
    expect(nameOf("chat:c2.jsonl")).toBe("乙学科 D2");
    expect(nameOf("chat:b1.jsonl")).toBe("书的对话");
    expect(nameOf("chat:f1.jsonl")).toBe("随手一问");
    const found = filterCanvasList(entries, "甲学科 D1", "未命名");
    expect(found.map((item) => item.entry.key)).toEqual(["chat:c1.jsonl"]);
    expect(entryTitle(entries.find((item) => item.key === "chat:c1.jsonl")!, folders.find((item) => item.key === "chat:c1.jsonl"))).toContain("12-20");
  });

  it("文件没了的跳过，键留在布局里", () => {
    const missingLayout: SidebarLayout = {
      version: 1,
      pins: [],
      areas: [{ id: "a", name: "领域", items: ["chat:gone.jsonl"] }],
      loose: ["subject:alpha"],
    };
    const entries = buildCanvasList({ canvases: [], folders: foldersOf(), subjectsReady: true, layout: missingLayout });
    expect(entries.some((item) => item.isChat)).toBe(false);
    expect(missingLayout.areas[0]?.items).toEqual(["chat:gone.jsonl"]);
  });
});
