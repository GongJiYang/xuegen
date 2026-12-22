/**
 * The 总控面板 view models: six tiles (normal / warn / loading), the 书房 rows
 * (order, modes, meta), and the unplanned-material list — plus a cross-check
 * that the tiles count the same facts `buildDay` / `ankiDueCount` count.
 */

import { describe, expect, it } from "vitest";
import type { CardsStats, CycleOverview, ShelfListItem, SubjectsOverview } from "@shared/data-protocol.js";
import type { RoutineState } from "@shared/routine.js";
import {
  bookTitle,
  courseShelfRows,
  panelTiles,
  shelfRows,
  unplannedMaterials,
  type PanelTile,
  type PanelTilesInput,
} from "./panel.js";
import { buildDay, buildWeek, type PlanbookInput } from "./planbook.js";
import { strings } from "../strings.js";
import {
  ANKI,
  CALENDAR_MONTH,
  COURSE_C,
  CYCLE_MONTH,
  OVERVIEW,
  SHELF_LIST,
  TODAY,
} from "./consistency-fixture.js";

const PLANBOOK: PlanbookInput = {
  today: TODAY,
  cycleMonths: [CYCLE_MONTH],
  calendarMonths: [CALENDAR_MONTH],
  shelf: SHELF_LIST,
  overview: OVERVIEW,
  courses: [],
  anki: ANKI,
};
const DAY = buildDay(PLANBOOK, TODAY);
const WEEK = buildWeek(PLANBOOK);

const ROUTINE: RoutineState = {
  date: TODAY,
  due: ["背单词 30 个", "锻炼 20 分钟"],
  done: ["背单词 30 个"],
  items: [],
  week: [],
};

const CARDS: CardsStats = {
  total: 505,
  unsynced: 39,
  broken: 0,
  decks: Array.from({ length: 9 }, (_, index) => ({ deck: `D${index}`, total: 50, unsynced: 4, files: [] })),
  pendingExtracts: 0,
};

function input(overrides: Partial<PanelTilesInput> = {}): PanelTilesInput {
  return {
    today: TODAY,
    overview: OVERVIEW,
    day: DAY,
    week: WEEK,
    shelf: SHELF_LIST,
    routine: ROUTINE,
    cards: CARDS,
    ...overrides,
  };
}

function tile(tiles: PanelTile[], key: PanelTile["key"]): PanelTile {
  const found = tiles.find((item) => item.key === key);
  if (!found) throw new Error(`没有 ${key} 这一格`);
  return found;
}

function book(overrides: Partial<ShelfListItem> & { slug: string }): ShelfListItem {
  return {
    title: `《${overrides.slug}》`,
    short: overrides.slug.toUpperCase(),
    slot: "planned",
    mode: "self",
    cards: "off",
    digests: [],
    order: 1,
    status: "reading",
    total: 10,
    position: 0,
    started: "2026-11-09",
    end: "",
    target: null,
    targetLate: null,
    extracts: [],
    coreRead: [],
    afterReads: [],
    upcoming: [],
    ...overrides,
  };
}

describe("panelTiles: six tiles, normal / loading", () => {
  it("cycle: 周期名与周数、预计收尾；晚开始也不标 warn（panel v2）", () => {
    const normal = tile(panelTiles(input()), "cycle");
    expect(normal).toEqual({ key: "cycle", value: "C1 · 第 1 周", sub: "预计 12-24 收尾", warn: false });

    const cycle = OVERVIEW.cycle;
    if (cycle === null) throw new Error("fixture 要有周期");
    // delayDays 不再进这一格：原计划 / 按现在进度两条线写在总进度最后一行。
    const delayed: CycleOverview = {
      ...OVERVIEW,
      cycle: { ...cycle, end: "2026-12-29", delayDays: 5 },
    };
    expect(tile(panelTiles(input({ overview: delayed })), "cycle")).toEqual({
      key: "cycle",
      value: "C1 · 第 1 周",
      sub: "预计 12-29 收尾",
      warn: false,
    });
  });

  it("cycle: 不在周期内时写「不在周期内」，overview 没读回来时留空", () => {
    const out: CycleOverview = { ...OVERVIEW, cycle: null };
    expect(tile(panelTiles(input({ overview: out })), "cycle")).toEqual({
      key: "cycle",
      value: "不在周期内",
      sub: "",
      warn: false,
    });
    expect(tile(panelTiles(input({ overview: null })), "cycle")).toEqual({
      key: "cycle",
      value: "",
      sub: "",
      warn: false,
    });
  });

  it("today: 完成 / 总项，第一个未完成主课写「先上 …」；都做完写「都做完了」", () => {
    const normal = tile(panelTiles(input()), "today");
    // 11-10 没读的讲后读跟到今天，算今天的一项；导读段也算今天的一项（旧的
    // aux 课次不再出格）。
    expect(normal).toEqual({ key: "today", value: "1 / 5 项", sub: "主攻日 · 先上 离散 D5", warn: false });

    const allDone = { ...DAY, items: DAY.items.map((item) => ({ ...item, mark: "done" as const })) };
    expect(tile(panelTiles(input({ day: allDone })), "today").sub).toBe("今天的都做完了");

    const outside = { ...DAY, type: null };
    expect(tile(panelTiles(input({ day: outside })), "today").sub).toBe("先上 离散 D5");
    expect(tile(panelTiles(input({ day: null })), "today")).toEqual({
      key: "today",
      value: "",
      sub: "",
      warn: false,
    });
  });

  it("today on a 整合日: 「整合日 · 先做两门周核实」 while 周核实 are left; one left reads 「先做周核实」", () => {
    const verify = (slug: string, mark: "now" | "done") => ({
      lane: "main" as const,
      text: `${slug} · 周核实`,
      short: `${slug} 周核实`,
      mark,
      slug,
      id: null,
    });
    const integration = {
      ...DAY,
      type: "整合" as const,
      items: [verify("离散", "now"), verify("CTM", "now")],
    };
    expect(tile(panelTiles(input({ day: integration })), "today").sub).toBe("整合日 · 先做两门周核实");
    const oneLeft = { ...integration, items: [verify("离散", "done"), verify("CTM", "now")] };
    expect(tile(panelTiles(input({ day: oneLeft })), "today").sub).toBe("整合日 · 先做周核实");
  });

  it("week: 全周完成 / 总项，小行只写还剩几项（不再数「过了日子还没做」）", () => {
    const normal = tile(panelTiles(input()), "week");
    expect(normal).toEqual({ key: "week", value: "3 / 12 项", sub: "还剩 9 项", warn: false });

    const quiet = {
      ...WEEK,
      days: WEEK.days.map((day) => ({ ...day, items: day.items.filter((item) => item.mark !== "warn") })),
    };
    const done = quiet.days.flatMap((day) => day.items).filter((item) => item.mark === "done").length;
    const total = quiet.days.flatMap((day) => day.items).length;
    expect(tile(panelTiles(input({ week: quiet })), "week")).toEqual({
      key: "week",
      value: `${done} / ${total} 项`,
      sub: `还剩 ${total - done} 项`,
      warn: false,
    });
    expect(tile(panelTiles(input({ week: null })), "week")).toEqual({
      key: "week",
      value: "",
      sub: "",
      warn: false,
    });
  });

  it("shelf: 在读的书（含导读）；小行是计划内那本的预计读完日", () => {
    const normal = tile(panelTiles(input()), "shelf");
    expect(normal).toEqual({ key: "shelf", value: "3 本在读", sub: "HTSP 预计 11-12 读完", warn: false });

    // 比目标晚的书不再标 warn，也不写「会晚 N 天」：只写预计读完的那一天。
    const late = book({ slug: "epp", short: "Epp", target: "2027-01-15", targetLate: 15, end: "2027-01-30" });
    const later = book({
      slug: "ctm",
      short: "CTM",
      order: 2,
      target: "2027-02-01",
      targetLate: 30,
      end: "2027-03-03",
    });
    expect(tile(panelTiles(input({ shelf: [late, later] })), "shelf")).toEqual({
      key: "shelf",
      value: "3 本在读",
      sub: "Epp 预计 01-30 读完",
      warn: false,
    });

    expect(tile(panelTiles(input({ shelf: null })), "shelf")).toEqual({
      key: "shelf",
      value: "",
      sub: "",
      warn: false,
    });
  });

  it("routine: 已勾 / 应做；没加载时留空，今天没有必做时不显示数字", () => {
    expect(tile(panelTiles(input()), "routine")).toEqual({
      key: "routine",
      value: "1/2",
      sub: "每日必做",
      warn: false,
    });

    expect(tile(panelTiles(input({ routine: { ...ROUTINE, due: [], done: [] } })), "routine")).toEqual({
      key: "routine",
      value: "",
      sub: "每日必做",
      warn: false,
    });
    expect(tile(panelTiles(input({ routine: null })), "routine")).toEqual({
      key: "routine",
      value: "",
      sub: "",
      warn: false,
    });
  });

  it("cards: 待同步数；broken > 0 时改写「B 张格式不全」并标 warn", () => {
    const normal = tile(panelTiles(input()), "cards");
    expect(normal).toEqual({ key: "cards", value: "39 张待同步", sub: "共 505 张 · 9 个牌组", warn: false });

    const broken = tile(panelTiles(input({ cards: { ...CARDS, broken: 3 } })), "cards");
    expect(broken).toEqual({
      key: "cards",
      value: "39 张待同步",
      sub: "共 505 张 · 3 张格式不全",
      warn: true,
    });
    expect(tile(panelTiles(input({ cards: null })), "cards")).toEqual({
      key: "cards",
      value: "",
      sub: "",
      warn: false,
    });
  });

  it("全部输入还在读取时，六格都留空", () => {
    const tiles = panelTiles({
      today: TODAY,
      overview: null,
      day: null,
      week: null,
      shelf: null,
      routine: null,
      cards: null,
    });
    expect(tiles.map((item) => [item.key, item.value, item.sub])).toEqual([
      ["cycle", "", ""],
      ["today", "", ""],
      ["week", "", ""],
      ["shelf", "", ""],
      ["routine", "", ""],
      ["cards", "", ""],
    ]);
  });
});

describe("shelfRows: 在读 → 导读课 → 暂停 → 排队", () => {
  const overview: CycleOverview = {
    ...OVERVIEW,
    courses: [
      ...OVERVIEW.courses.filter((course) => course.role !== "aux"),
      {
        slug: COURSE_C,
        subject: "c-systems-programming",
        role: "aux",
        name: "Effective C",
        total: 7,
        done: 1,
        end: "2026-12-23",
        next: null,
        lessons: [],
      },
      {
        slug: "ds-guide",
        subject: "data-structures",
        role: "aux",
        name: "数据结构",
        total: 10,
        done: 2,
        end: "2026-12-24",
        next: null,
        lessons: [],
      },
    ],
  };
  const shelf: ShelfListItem[] = [
    book({
      slug: "epp",
      short: "Epp",
      title: "Epp 书",
      position: 3,
      total: 81,
      end: "2027-01-30",
      target: "2027-01-15",
      targetLate: 15,
      coreRead: [{ pages: "12–15", course: "epp", label: "§1.3", date: "2026-11-09" }],
    }),
    book({
      slug: "htsp",
      short: "HTSP",
      title: "HTSP 书",
      order: 3,
      status: "paused",
      position: 3,
      total: 12,
      started: "2026-10-30",
    }),
    book({
      slug: "ctm",
      short: "CTM",
      title: "CTM 书",
      order: 2,
      status: "queued",
      total: 79,
      started: "",
      end: "2027-02-10",
    }),
    book({ slug: "old", short: "OLD", title: "读完的", order: 4, status: "done", position: 10 }),
  ];

  it("排序与字段：读完的不列，顺序是 在读 → 导读课 → 暂停 → 排队", () => {
    const rows = shelfRows({ today: TODAY, shelf, overview, week: WEEK });
    expect(rows.map((row) => [row.slug, row.status])).toEqual([
      ["epp", "reading"],
      [COURSE_C, "reading"],
      ["ds-guide", "reading"],
      ["htsp", "paused"],
      ["ctm", "queued"],
    ]);
    const epp = rows[0];
    if (!epp) throw new Error("没有 epp 行");
    expect(epp).toMatchObject({
      kind: "book",
      mode: "after-self",
      unit: "段",
      done: 3,
      total: 81,
      warn: false,
      target: "2027-01-15",
      subject: null,
    });
    // 预计日与目标日两个平日子（panel v2）：不写「会晚 N 天」。
    expect(epp.meta).toBe("每天 · 预计 01-30 读完 · 目标 01-15 · 做卡 关");
    expect(epp.progress).toBe("3 / 81 段");
    expect(epp.readMode).toBe("self");
  });

  it("导读课行：星期来自 subjectDays，预计日期是课程的 end", () => {
    const rows = shelfRows({ today: TODAY, shelf, overview, week: WEEK });
    const ec = rows.find((row) => row.slug === COURSE_C);
    const ds = rows.find((row) => row.slug === "ds-guide");
    expect(ec).toMatchObject({ kind: "guide", mode: "guide", unit: "节", done: 1, total: 7 });
    expect(ec?.meta).toBe("周一、周三 · 预计 12-23 读完");
    expect(ds?.meta).toBe("周二、周四 · 预计 12-24 读完");
    // 书房页一行状态（12-07）：进度 + 节奏 / 预计读完，科目取课程的 subject。
    expect(ec?.subject).toBe("c-systems-programming");
    expect(ec?.line).toBe("1 / 7 节 · 周一、周三 · 预计 12-23 读完");
    expect(ds?.subject).toBe("data-structures");
    expect(ds?.line).toBe("2 / 10 节 · 周二、周四 · 预计 12-24 读完");
  });

  it("暂停的 meta 是「已暂停 · 读到第 n 段」；排队的 meta 写前一本并放最后", () => {
    const rows = shelfRows({ today: TODAY, shelf, overview, week: WEEK });
    expect(rows.find((row) => row.slug === "htsp")?.meta).toBe("已暂停 · 读到第 3 段 · 做卡 关");
    const last = rows[rows.length - 1];
    expect(last?.slug).toBe("ctm");
    expect(last?.meta).toBe("排在 Epp 后面 · 预计 02-10 读完 · 做卡 关");
  });

  it("导读书（slot guided）行：mode guide、单位「节」、meta 用科目的导读日与书自己的 end", () => {
    const guidedOverview: CycleOverview = {
      ...overview,
      cycle:
        overview.cycle === null
          ? null
          : {
              ...overview.cycle,
              subjectDays: {
                ...overview.cycle.subjectDays,
                "data-structures-algorithms": ["周二", "周四"],
              },
            },
    };
    const guided = book({
      slug: "ds-book",
      short: "数据结构",
      title: "数据结构",
      slot: "guided",
      subject: "data-structures-algorithms",
      status: "reading",
      position: 1,
      total: 14,
      end: "2026-12-29",
    });
    const rows = shelfRows({
      today: TODAY,
      shelf: [guided, ...shelf],
      overview: guidedOverview,
      week: WEEK,
    });
    const row = rows.find((entry) => entry.slug === "ds-book");
    expect(row).toMatchObject({ kind: "book", mode: "guide", unit: "节", done: 1, total: 14 });
    expect(row?.meta).toBe(`${strings.panel.guideMeta(["周二", "周四"], "2026-12-29")} · 做卡 关`);
    // 自读书照旧：还是「段」、还是 bookMeta。
    expect(rows.find((entry) => entry.slug === "epp")).toMatchObject({ mode: "after-self", unit: "段" });
  });

  it("按星期读的书，读日取书页自己的 days，不用周期页的 subjectDays", () => {
    const guidedOverview: CycleOverview = {
      ...overview,
      cycle:
        overview.cycle === null
          ? null
          : {
              ...overview.cycle,
              subjectDays: {
                ...overview.cycle.subjectDays,
                "data-structures-algorithms": ["周一", "周三"],
              },
            },
    };
    const guided = book({
      slug: "ds-book",
      short: "数据结构",
      title: "数据结构",
      slot: "guided",
      subject: "data-structures-algorithms",
      days: "tue,thu",
      status: "reading",
      position: 1,
      total: 14,
      end: "2026-12-29",
    });
    const rows = shelfRows({
      today: TODAY,
      shelf: [guided],
      overview: guidedOverview,
      week: WEEK,
    });
    const row = rows.find((entry) => entry.slug === "ds-book");
    expect(row?.meta.startsWith("周二、四")).toBe(true);
  });

  it("自己读：读日 + 预计 + 做卡；进度是 position / total 段", () => {
    const self = book({
      slug: "self-book",
      short: "自己读",
      title: "自己读",
      mode: "self",
      days: "mon,fri,sat",
      status: "reading",
      position: 0,
      total: 26,
      end: "2027-01-30",
      cards: "off",
    });
    const rows = shelfRows({ today: TODAY, shelf: [self], overview, week: WEEK });
    const row = rows.find((entry) => entry.slug === "self-book");
    expect(row?.progress).toBe("0 / 26 段");
    expect(row?.meta).toBe("周一、五、六 · 预计 01-30 读完 · 做卡 关");
    expect(row?.readMode).toBe("self");
    expect(row?.cards).toBe("off");
  });

  it("书房页一行状态 line：读日 · 进度 · 预计读完，不含做卡（12-07）", () => {
    const guided = book({
      slug: "effective-c",
      short: "Effective C",
      title: "Effective C（第 2 版）",
      slot: "guided",
      subject: "c-systems-programming",
      days: "mon,wed",
      status: "reading",
      position: 0,
      total: 14,
      end: "2027-01-20",
      cards: "on",
    });
    const rows = shelfRows({ today: TODAY, shelf: [guided], overview, week: WEEK });
    const row = rows.find((entry) => entry.slug === "effective-c");
    expect(row?.line).toBe("周一、三 · 0 / 14 节 · 预计 01-20 读完");
    expect(row?.line).not.toContain("做卡");
    expect(row?.subject).toBe("c-systems-programming");
  });

  it("代读：每天一段 + 要点进度 + 做卡开", () => {
    const proxy = book({
      slug: "proxy-book",
      short: "代读",
      title: "代读",
      mode: "proxy",
      days: null,
      status: "reading",
      position: 0,
      total: 12,
      digests: [1, 2],
      end: "2026-12-13",
      cards: "on",
    });
    const rows = shelfRows({ today: TODAY, shelf: [proxy], overview, week: WEEK });
    const row = rows.find((entry) => entry.slug === "proxy-book");
    expect(row?.progress).toBe("要点 2 / 12 段");
    expect(row?.meta).toBe("每天一段 · 预计 12-13 读完 · 做卡 开");
    expect(row?.readMode).toBe("proxy");
    expect(row?.lastDigest).toBe(2);
  });

  it("代读还没写过要点时 lastDigest 为 null；自己读的书也是 null", () => {
    const proxy = book({ slug: "proxy-none", mode: "proxy", digests: [] });
    const self = book({ slug: "self-none", mode: "self", digests: [] });
    const rows = shelfRows({ today: TODAY, shelf: [proxy, self], overview, week: WEEK });
    expect(rows.find((entry) => entry.slug === "proxy-none")?.lastDigest).toBeNull();
    expect(rows.find((entry) => entry.slug === "self-none")?.lastDigest).toBeNull();
  });

  it("跟课读的教材不进书房行；courseShelfRows 给出没读完的，meta 只写读法", () => {
    const course = book({
      slug: "epp-course",
      short: "Epp",
      title: "Epp 教材",
      mode: "course",
      status: "reading",
      afterReads: [
        {
          index: 1,
          label: "§1.1",
          pages: "1–5",
          course: "discrete-math-epp",
          date: "2026-11-11",
          done: true,
          readOn: "2026-11-11",
        },
        {
          index: 2,
          label: "§1.2",
          pages: "6–9",
          course: "discrete-math-epp",
          date: "2026-11-12",
          done: false,
          readOn: null,
        },
        {
          index: 3,
          label: "§1.3",
          pages: "10–12",
          course: "discrete-math-epp",
          date: "2026-11-13",
          done: false,
          readOn: null,
        },
      ],
    });
    const rows = shelfRows({ today: TODAY, shelf: [course], overview, week: WEEK });
    expect(rows.map((row) => row.slug)).not.toContain("epp-course");
    const courses = courseShelfRows([course]);
    expect(courses).toEqual([
      {
        slug: "epp-course",
        short: "Epp",
        title: "Epp 教材",
        meta: "跟课读",
        subject: null,
      },
    ]);
  });

  it("暂停的书：meta 以「已暂停」开头、以「做卡 关」结尾，中间没有读日", () => {
    const rows = shelfRows({ today: TODAY, shelf, overview, week: WEEK });
    const paused = rows.find((row) => row.slug === "htsp");
    expect(paused?.meta.startsWith("已暂停")).toBe(true);
    expect(paused?.meta.endsWith("做卡 关")).toBe(true);
    expect(paused?.meta).not.toContain("周");
  });

  it("本周有 lane after 且 slug 相同 → after-self，不看 coreRead", () => {
    const week = {
      ...WEEK,
      days: WEEK.days.map((day) => ({
        ...day,
        items:
          day.date === TODAY
            ? [
                {
                  lane: "after" as const,
                  text: "讲后读",
                  short: "",
                  mark: "plan" as const,
                  slug: "ctm",
                  id: null,
                },
              ]
            : day.items,
      })),
    };
    const rows = shelfRows({ today: TODAY, shelf, overview, week });
    expect(rows.find((row) => row.slug === "ctm")?.mode).toBe("after-self");
    expect(rows.find((row) => row.slug === "htsp")?.mode).toBe("self");
  });
});

describe("unplannedMaterials: 只取 ◌（mark none）", () => {
  it("按科目顺序列出 subject/subjectTitle/title/type/role", () => {
    const subjects: SubjectsOverview = {
      date: TODAY,
      cycle: null,
      subjects: [
        {
          slug: "discrete-math",
          title: "离散数学",
          layer: "基础",
          route: "C1",
          main: true,
          courses: ["epp"],
          materials: [
            { type: "书籍", mark: "now", status: "学习中", role: "主线", title: "Epp", course: "epp" },
            { type: "书籍", mark: "none", status: "未制定计划", role: "参考", title: "Rosen", course: null },
          ],
          defaultStyle: null,
        },
        {
          slug: "c-lang",
          title: "C 语言",
          layer: "基础",
          route: "C1",
          main: false,
          courses: [],
          materials: [
            { type: "在线书籍", mark: "done", status: "已摄取", role: "主线", title: "K&R", course: null },
            { type: "视频", mark: "none", status: "未制定计划", role: "拓展", title: "CS50", course: null },
          ],
          defaultStyle: null,
        },
      ],
    };
    expect(unplannedMaterials(subjects)).toEqual([
      { subject: "discrete-math", subjectTitle: "离散数学", title: "Rosen", type: "书籍", role: "参考" },
      { subject: "c-lang", subjectTitle: "C 语言", title: "CS50", type: "视频", role: "拓展" },
    ]);
  });
});

describe("跨处一致：面板与既有视图数的是同一件事", () => {
  it("今天完成数 = buildDay 的 done 项数；每日必做角标 = 今日卡里已勾的 due 个数", () => {
    const tiles = panelTiles(input());
    const todayDone = DAY.items.filter((item) => item.mark === "done").length;
    expect(tile(tiles, "today").value).toBe(`${todayDone} / ${DAY.items.length} 项`);
    const done = ROUTINE.due.filter((name) => ROUTINE.done.includes(name)).length;
    expect(tile(tiles, "routine").value).toBe(`${done}/${ROUTINE.due.length}`);
  });
});

describe("unplannedMaterials: 路径不进书名", () => {
  it("把链接路径当书名时，只显示书名，不带 raw/ 路径", () => {
    const subjects = {
      subjects: [
        {
          slug: "data-structures-algorithms",
          title: "数据结构与算法",
          materials: [
            {
              type: "书籍",
              mark: "none",
              status: "未制定计划",
              role: "参考",
              title: "CLRS《Introduction to Algorithms》4th（`raw/学习路径/数据结构/clrs.pdf`）",
              course: null,
            },
          ],
        },
      ],
    } as unknown as SubjectsOverview;
    const [item] = unplannedMaterials(subjects);
    expect(item?.title).toBe("CLRS《Introduction to Algorithms》4th");
    expect(item?.title).not.toMatch(/raw\//);
  });
});

describe("bookTitle", () => {
  it("drops a trailing path note, with or without more notes after the path", () => {
    expect(bookTitle("SICP（`raw/library/sicp.pdf`）")).toBe("SICP");
    expect(
      bookTitle(
        "CLRS《Introduction to Algorithms》4th（`raw/学习路径/数据结构和算法/x.pdf`，1312 页，书目未建 source 页）",
      ),
    ).toBe("CLRS《Introduction to Algorithms》4th");
    expect(bookTitle("Davies · A Cool Brisk Walk")).toBe("Davies · A Cool Brisk Walk");
    expect(bookTitle("离散数学（Epp, 5th ed）")).toBe("离散数学（Epp, 5th ed）");
  });
});

describe("panelTiles — 周核实关着", () => {
  it("整合日的今天格只写「整合日」，不提示做周核实", () => {
    const integration = { ...DAY, type: "整合" as const, items: [] };
    expect(tile(panelTiles(input({ day: integration, weekly: false })), "today").sub).toBe("整合日");
  });
});
