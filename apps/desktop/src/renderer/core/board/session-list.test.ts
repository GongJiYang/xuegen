import { describe, expect, it } from "vitest";
import type { SessionMeta } from "@shared/data-protocol.js";
import { sessionGroups, roleOfRow, mergeLessons, previousMonth, type SessionListContext } from "./session-list.js";
import { withActionMarker, withPreface } from "../chat/action-marker.js";
import { domainAskMessage } from "./domain.js";

const DIR = "/home/sessions";

function meta(
  name: string,
  startedAt: number,
  firstUser: string,
  pin: string | null,
  count: number,
): SessionMeta {
  return { file: `${DIR}/${name}`, startedAt, firstUser, pin, count };
}

const CONTROL = `${DIR}/2026-11-08T09-00-00-000Z_ctrl.jsonl`;
const COURSE = `${DIR}/2026-11-08T10-00-00-000Z_epp.jsonl`;

const BASE_CTX: SessionListContext = {
  current: COURSE,
  today: "2026-11-08",
  tzOffsetMinutes: 0,
  controlFiles: [CONTROL],
  courseSessions: { epp: COURSE },
  bookSessions: {},
  bookShorts: {},
  liveBookShorts: {},
  courseNames: { epp: "离散", ctm: "CTM" },
  lessons: {
    "2026-11-08": [{ course: "epp", id: "D2", content: "Ch2 §2.1–2.2：真值表" }],
  },
};

function ctx(overrides: Partial<SessionListContext> = {}): SessionListContext {
  return { ...BASE_CTX, ...overrides };
}

describe("roleOfRow", () => {
  const rows = sessionGroups(
    [
      meta(
        "2026-11-08T09-00-00-000Z_ctrl.jsonl",
        Date.UTC(2026, 10, 8, 9, 0),
        "/skill:cycle-plan 给出今天的简报",
        null,
        4,
      ),
      meta(
        "2026-11-08T10-00-00-000Z_epp.jsonl",
        Date.UTC(2026, 10, 8, 10, 0),
        "⟦xuegen:resume|epp|离散⟧",
        "离散 D2",
        9,
      ),
      meta("2026-11-07T18-00-00-000Z_free.jsonl", Date.UTC(2026, 10, 7, 18, 0), "帮我理解递归", null, 2),
    ],
    ctx(),
  ).flatMap((group) => group.rows);

  it("opens 总控 rows as control and course rows as that course", () => {
    expect(roleOfRow(rows.find((row) => row.kind === "control"))).toEqual({ kind: "control" });
    expect(roleOfRow(rows.find((row) => row.kind === "course"))).toEqual({ kind: "course", slug: "epp" });
    expect(roleOfRow(rows.find((row) => row.kind === "free"))).toEqual({ kind: "free" });
  });

  it("refuses to guess: an unknown or unpinned row is free", () => {
    const unpinned = { ...rows[0]!, kind: "course" as const, slug: null };
    expect(roleOfRow(undefined)).toEqual({ kind: "free" });
    expect(roleOfRow(unpinned)).toEqual({ kind: "free" });
  });

  it("opens a domain row with the read-only domain role, not a course role", () => {
    // 领域标记的 slug 位是科目 id；当成课程行会把课程写权限给这个只读会话。
    const row = sessionGroups(
      [
        meta(
          "2026-11-08T11-00-00-000Z_domain.jsonl",
          Date.UTC(2026, 10, 8, 11, 0),
          "编程范式里「闭包」是什么\n⟦xuegen:domain|programming-paradigms|编程范式⟧",
          null,
          2,
        ),
      ],
      ctx({ courseSessions: {} }),
    )[0]?.rows[0];
    expect(row).toMatchObject({ kind: "domain", slug: "programming-paradigms", tag: "问这门课" });
    expect(roleOfRow(row)).toEqual({ kind: "domain", subject: "programming-paradigms" });
  });

  it("recognizes a book session by its marker and names it from the short name", () => {
    const row = sessionGroups(
      [
        meta(
          "2026-11-08T12-30-00-000Z_book.jsonl",
          Date.UTC(2026, 10, 8, 12, 30),
          withActionMarker("第 1 节讲什么", "book", { slug: "epp", title: "Epp" }),
          null,
          2,
        ),
      ],
      ctx({ courseSessions: {}, bookSessions: { epp: `${DIR}/2026-11-08T12-30-00-000Z_book.jsonl` } }),
    )[0]?.rows[0];
    expect(row).toMatchObject({ kind: "book", slug: "epp", tag: "书", title: "Epp" });
    expect(roleOfRow(row)).toEqual({ kind: "book", slug: "epp" });
  });

  it("recognizes a fresh book session with no marker yet from bookSessions", () => {
    const row = sessionGroups(
      [
        meta(
          "2026-11-08T12-40-00-000Z_book.jsonl",
          Date.UTC(2026, 10, 8, 12, 40),
          "",
          null,
          0,
        ),
      ],
      ctx({ courseSessions: {}, bookSessions: { epp: `${DIR}/2026-11-08T12-40-00-000Z_book.jsonl` } }),
    )[0]?.rows[0];
    expect(row).toMatchObject({ kind: "book", slug: "epp", tag: "书", title: "书" });
    expect(roleOfRow(row)).toEqual({ kind: "book", slug: "epp" });
  });

  it("names a 陪读 book session from bookShorts when its marker carries no book title", () => {
    // 从今日卡「陪读 →」新开的书的会话，第一句是 accompany 标记（不带书短名）：
    // 标题只能从设置里记下的书短名来，不能只剩「书」。
    const row = sessionGroups(
      [
        meta(
          "2026-11-08T12-50-00-000Z_accompany.jsonl",
          Date.UTC(2026, 10, 8, 12, 50),
          withActionMarker("陪我读这一段", "accompany"),
          null,
          2,
        ),
      ],
      ctx({
        courseSessions: {},
        bookSessions: { ctm: `${DIR}/2026-11-08T12-50-00-000Z_accompany.jsonl` },
        bookShorts: { ctm: "CTM" },
      }),
    )[0]?.rows[0];
    expect(row).toMatchObject({ kind: "book", slug: "ctm", tag: "书", title: "CTM" });
    expect(roleOfRow(row)).toEqual({ kind: "book", slug: "ctm" });
  });

  const BOOK_FILE = `${DIR}/2026-11-08T12-50-00-000Z_accompany.jsonl`;
  const bookCtx = (overrides: Partial<SessionListContext>): SessionListContext =>
    ctx({ courseSessions: {}, bookSessions: { ctm: BOOK_FILE }, ...overrides });
  const bookRow = (overrides: Partial<SessionListContext>) =>
    sessionGroups(
      [
        meta(
          "2026-11-08T12-50-00-000Z_accompany.jsonl",
          Date.UTC(2026, 10, 8, 12, 50),
          withActionMarker("陪我读这一段", "accompany"),
          null,
          2,
        ),
      ],
      bookCtx(overrides),
    )[0]?.rows[0];

  it("prefers the book page's current short name over the remembered one", () => {
    const row = bookRow({ bookShorts: { ctm: "旧名" }, liveBookShorts: { ctm: "离散" } });
    expect(row).toMatchObject({ kind: "book", slug: "ctm", title: "离散" });
  });

  it("uses the remembered short name when the book page no longer lists it", () => {
    const row = bookRow({ bookShorts: { ctm: "旧名" }, liveBookShorts: { epp: "Epp" } });
    expect(row?.title).toBe("旧名");
  });

  it("falls back to the marker's book title, then 「书」, when neither has a name", () => {
    const marked = sessionGroups(
      [
        meta(
          "2026-11-08T12-45-00-000Z_book.jsonl",
          Date.UTC(2026, 10, 8, 12, 45),
          withActionMarker("第 1 节讲什么", "book", { slug: "ctm", title: "CTM" }),
          null,
          2,
        ),
      ],
      bookCtx({}),
    )[0]?.rows[0];
    expect(marked).toMatchObject({ kind: "book", slug: "ctm", title: "CTM" });
    expect(bookRow({})?.title).toBe("书");
  });

  it("still falls back to 「书」 when bookShorts has no short name for the slug", () => {
    const row = sessionGroups(
      [
        meta(
          "2026-11-08T12-55-00-000Z_accompany.jsonl",
          Date.UTC(2026, 10, 8, 12, 55),
          withActionMarker("陪我读这一段", "accompany"),
          null,
          2,
        ),
      ],
      ctx({ courseSessions: {}, bookSessions: { ctm: `${DIR}/2026-11-08T12-55-00-000Z_accompany.jsonl` } }),
    )[0]?.rows[0];
    expect(row).toMatchObject({ kind: "book", slug: "ctm", title: "书" });
  });

  it("does not treat a 代读 / 陪读 ask marker as a course row", () => {
    const row = sessionGroups(
      [
        meta(
          "2026-11-08T12-00-00-000Z_ask.jsonl",
          Date.UTC(2026, 10, 8, 12, 0),
          "陪读这段\n⟦xuegen:ask|models-mark-manson|Models⟧",
          null,
          2,
        ),
      ],
      ctx({ courseSessions: {} }),
    )[0]?.rows[0];
    expect(row).toMatchObject({ kind: "free", slug: null, tag: "自由" });
    expect(roleOfRow(row)).toEqual({ kind: "free" });
  });

  it("names a domain row 「问 · 科目标题」 from the marker title", () => {
    const row = sessionGroups(
      [
        meta(
          "2026-11-08T11-00-00-000Z_domain.jsonl",
          Date.UTC(2026, 10, 8, 11, 0),
          "问这门课\n⟦xuegen:domain|programming-paradigms|编程语言与编程范式⟧",
          null,
          2,
        ),
      ],
      ctx({ courseSessions: {} }),
    )[0]?.rows[0];
    expect(row?.title).toBe("问 · 编程语言与编程范式");
  });

  it("drops the old 「领域 · 」 prefix a domain marker used to carry", () => {
    const row = sessionGroups(
      [
        meta(
          "2026-11-08T11-00-00-000Z_domain.jsonl",
          Date.UTC(2026, 10, 8, 11, 0),
          "问领域\n⟦xuegen:domain|programming-paradigms|领域 · 编程语言与编程范式⟧",
          null,
          2,
        ),
      ],
      ctx({ courseSessions: {} }),
    )[0]?.rows[0];
    expect(row?.title).toBe("问 · 编程语言与编程范式");
    expect(row?.title).not.toContain("问 · 领域 · ");
  });

  it("names a domain row by the first question its marker carried", () => {
    const row = sessionGroups(
      [
        meta(
          "2026-11-08T11-00-00-000Z_domain.jsonl",
          Date.UTC(2026, 10, 8, 11, 0),
          domainAskMessage("programming-paradigms", "编程语言与编程范式", "迭代计算和递归计算差在哪？"),
          null,
          2,
        ),
      ],
      ctx({ courseSessions: {} }),
    )[0]?.rows[0];
    expect(row?.question).toBe("迭代计算和递归计算差在哪？");
  });

  it("has no question for a domain row opened before questions were wrapped", () => {
    const row = sessionGroups(
      [
        meta(
          "2026-11-08T11-00-00-000Z_domain.jsonl",
          Date.UTC(2026, 10, 8, 11, 0),
          "问这门课\n⟦xuegen:domain|programming-paradigms|编程语言与编程范式⟧",
          null,
          2,
        ),
      ],
      ctx({ courseSessions: {} }),
    )[0]?.rows[0];
    expect(row?.question).toBeNull();
  });

  it("has no question for a row that is not a 领域 session", () => {
    const row = sessionGroups(
      [meta("2026-11-07T18-00-00-000Z_free.jsonl", Date.UTC(2026, 10, 7, 18, 0), "帮我理解递归", null, 2)],
      ctx({ courseSessions: {} }),
    )[0]?.rows[0];
    expect(row?.question).toBeNull();
  });
});

describe("sessionGroups: pins whose course short name contains a space", () => {
  const C_FILE = `${DIR}/2026-11-08T12-00-00-000Z_c.jsonl`;
  const pinned = (pin: string): SessionMeta =>
    meta("2026-11-08T12-00-00-000Z_c.jsonl", Date.UTC(2026, 10, 8, 12, 0), "继续上次的课", pin, 3);
  const cCtx = (overrides: Partial<SessionListContext> = {}): SessionListContext =>
    ctx({
      courseSessions: { "c-language": C_FILE },
      courseNames: { "c-language": "C 语言" },
      lessons: { "2026-11-08": [{ course: "c-language", id: "D1", content: "Ch1 起步" }] },
      ...overrides,
    });

  it("splits 「C 语言 D1」 into the course name and the lesson id", () => {
    const row = sessionGroups([pinned("C 语言 D1")], cCtx())[0]?.rows[0];
    expect(row).toMatchObject({ kind: "course", slug: "c-language", tag: "C 语言", title: "D1 Ch1 起步" });
  });

  it("keeps 「C 语言」 as the tag when the slug is unknown", () => {
    const row = sessionGroups([pinned("C 语言 D1")], cCtx({ courseSessions: {}, courseNames: {} }))[0]
      ?.rows[0];
    expect(row).toMatchObject({ kind: "course", slug: null, tag: "C 语言", title: "D1" });
  });

  it("keeps the old shapes: 「离散 D2」, a bare 「D3」 and a review 「离散 R1-D2」", () => {
    const rows = (pin: string): ReturnType<typeof sessionGroups>[number] | undefined =>
      sessionGroups(
        [meta("2026-11-08T10-00-00-000Z_epp.jsonl", Date.UTC(2026, 10, 8, 10, 0), "继续上次的课", pin, 9)],
        ctx(),
      )[0];
    expect(rows("离散 D2")?.rows[0]).toMatchObject({ tag: "离散", title: "D2 Ch2 §2.1–2.2：真值表" });
    expect(rows("D3")?.rows[0]).toMatchObject({ tag: "离散", title: "D3" });
    expect(rows("离散 R1-D2")?.rows[0]).toMatchObject({ tag: "离散", title: "R1-D2" });
  });
});

describe("sessionGroups — opening prompt lesson id", () => {
  it("D6、D8 两个会话各写自己的课次，不都写默认那节", () => {
    const d6 = `${DIR}/2026-12-15T09-00-00-000Z_ctm.jsonl`;
    const d8 = `${DIR}/2026-12-15T11-00-00-000Z_ctm.jsonl`;
    const rows = sessionGroups(
      [
        meta("2026-12-15T09-00-00-000Z_ctm.jsonl", Date.UTC(2026, 11, 15, 9), "开始今天的 CTM", "CTM D6", 3),
        meta("2026-12-15T11-00-00-000Z_ctm.jsonl", Date.UTC(2026, 11, 15, 11), "开始今天的 CTM", "CTM D6", 4),
      ],
      ctx({
        courseSessions: { ctm: d8 },
        courseLessonSessions: { ctm: { day: "2026-12-15", lessons: { D6: d6, D8: d8 } } },
        lessons: {
          "2026-12-15": [
            { course: "ctm", id: "D6", content: "Ch4 §4.4：合一" },
            { course: "ctm", id: "D8", content: "Ch4 §4.6：软实时编程" },
          ],
        },
      }),
    )[0]!.rows;
    expect(rows.map((row) => row.title)).toEqual([
      "D8 Ch4 §4.6：软实时编程",
      "D6 Ch4 §4.4：合一",
    ]);
  });

  it("认得开场消息的新旧两种日期写法", () => {
    const file = `${DIR}/2026-12-23T10-00-00-000Z_ctm.jsonl`;
    const lessonCtx = ctx({
      courseSessions: { ctm: file },
      lessons: {
        "2026-12-23": [{ course: "ctm", id: "D9", content: "Ch5 §5.2–5.3：数列与归纳" }],
      },
    });
    const rowFor = (firstUser: string) =>
      sessionGroups(
        [meta("2026-12-23T10-00-00-000Z_ctm.jsonl", Date.UTC(2026, 11, 23, 10), firstUser, "CTM D8", 2)],
        lessonCtx,
      )[0]?.rows[0];
    expect(rowFor(withActionMarker("开始今天的 CTM，今天这节：D9（2026-12-23）。", "open", { slug: "ctm", title: "CTM" }))?.title).toBe(
      "D9 Ch5 §5.2–5.3：数列与归纳",
    );
    expect(
      rowFor(withActionMarker("开始今天的 CTM，今天这节：D9（排在 2026-12-23）。", "open", { slug: "ctm", title: "CTM" }))
        ?.title,
    ).toBe("D9 Ch5 §5.2–5.3：数列与归纳");
    expect(
      rowFor(withActionMarker("继续 CTM，从 D9（排在 2026-12-23） 开始。", "resume", { slug: "ctm", title: "CTM" }))?.title,
    ).toBe("D9 Ch5 §5.2–5.3：数列与归纳");
  });

  it("prefers the lesson named after 下次起点 over a stale pin", () => {
    const file = `${DIR}/2026-12-15T01-45-54-855Z_ctm.jsonl`;
    const row = sessionGroups(
      [
        meta(
          "2026-12-15T01-45-54-855Z_ctm.jsonl",
          Date.UTC(2026, 11, 15, 1, 45),
          withActionMarker(
            "开始今天的 CTM 7 周学习计划，下次起点：2026-12-15（周二）：D6 · Ch4 §4.4–4.5、§4.8（课程文件：wiki/courses/ctm.md）",
            "open",
            { slug: "ctm", title: "CTM 7 周学习计划" },
          ),
          "CTM D5 12-10",
          2,
        ),
      ],
      ctx({
        courseSessions: { ctm: file },
        lessons: {
          "2026-12-15": [{ course: "ctm", id: "D5", content: "Ch4 §4.1–4.3：dataflow 变量、线程、流" }],
          "2026-12-17": [{ course: "ctm", id: "D6", content: "Ch4 §4.4–4.5、§4.8：惰性求值、声明式并发的局限" }],
        },
      }),
    )[0]?.rows[0];
    expect(row).toMatchObject({
      kind: "course",
      slug: "ctm",
      title: "D6 Ch4 §4.4–4.5、§4.8：惰性求值、声明式并发的局限",
    });
  });

  it("recognizes a lesson id in an unpinned opening message even when the mapping is another day", () => {
    const newer = `${DIR}/2026-12-24T09-00-00-000Z_ctm.jsonl`;
    const rowFor = (lessons: SessionListContext["lessons"]) =>
      sessionGroups(
        [
          meta(
            "2026-12-23T09-00-00-000Z_ctm.jsonl",
            Date.UTC(2026, 11, 23, 9),
            withActionMarker("开始今天的 CTM，今天这节：D10（2026-12-23）。", "open", {
              slug: "ctm",
              title: "CTM",
            }),
            null,
            1,
          ),
        ],
        ctx({
          courseSessions: { ctm: newer },
          courseLessonSessions: { ctm: { day: "2026-12-24", lessons: { D11: newer } } },
          lessons,
        }),
      )[0]?.rows[0];
    expect(rowFor({ "2026-12-23": [{ course: "ctm", id: "D10", content: "Ch6 递归" }] })?.title).toBe(
      "D10 Ch6 递归",
    );
    expect(rowFor({})?.title).toBe("D10");
  });

  it.each(["第 3 讲", "R2-D4"])("recognizes %s in an unpinned opening message", (id) => {
    const row = sessionGroups(
      [
        meta(
          "2026-12-23T10-00-00-000Z_ctm.jsonl",
          Date.UTC(2026, 11, 23, 10),
          withActionMarker(`开始今天的 CTM，今天这节：${id}（排在 2026-12-23）。`, "open", {
            slug: "ctm",
            title: "CTM",
          }),
          null,
          2,
        ),
      ],
      ctx({
        courseSessions: {},
        lessons: { "2026-12-23": [{ course: "ctm", id, content: "主题" }] },
      }),
    )[0]?.rows[0];
    expect(row?.title).toBe(`${id} 主题`);
  });

  it.each([
    ["2026-12-23（周三）D2：先补上 D1 缺的那一类改写，再进 Ch2", "D2"],
    ["2026-12-23(周三)第 4 讲：先回忆 D1 的两处", "第 4 讲"],
  ])("takes the lesson right after the date, not one mentioned later: %s", (start, id) => {
    const row = sessionGroups(
      [
        meta(
          "2026-12-23T10-00-00-000Z_ctm.jsonl",
          Date.UTC(2026, 11, 23, 10),
          withActionMarker(`开始今天的 CTM，下次起点：${start}`, "open", { slug: "ctm", title: "CTM" }),
          null,
          2,
        ),
      ],
      ctx({ courseSessions: {} }),
    )[0]?.rows[0];
    expect(row?.title).toBe(id);
  });

  it("keeps the opening action title when the unpinned opening names no lesson", () => {
    const row = sessionGroups(
      [
        meta(
          "2026-12-23T10-00-00-000Z_ctm.jsonl",
          Date.UTC(2026, 11, 23, 10),
          withActionMarker("开始今天的 CTM", "open", { slug: "ctm", title: "CTM" }),
          null,
          2,
        ),
      ],
      ctx({ courseSessions: {} }),
    )[0]?.rows[0];
    expect(row?.title).toBe("开今天的课");
  });

  it("does not treat a D5 in a non-opening course message as the lesson", () => {
    const file = `${DIR}/2026-12-23T10-00-00-000Z_ctm.jsonl`;
    const row = sessionGroups(
      [meta("2026-12-23T10-00-00-000Z_ctm.jsonl", Date.UTC(2026, 11, 23, 10), "帮我讲讲 D5 那节", null, 2)],
      ctx({
        courseSessions: { ctm: file },
        lessons: { "2026-12-23": [{ course: "ctm", id: "D5", content: "集合" }] },
      }),
    )[0]?.rows[0];
    expect(row?.title).toBe("帮我讲讲 D5 那节");
  });

  it("reads an unpinned 接着学下一节 message with lessonIdFromPreface", () => {
    const file = `${DIR}/2026-12-23T10-00-00-000Z_ctm.jsonl`;
    const row = sessionGroups(
      [
        meta(
          "2026-12-23T10-00-00-000Z_ctm.jsonl",
          Date.UTC(2026, 11, 23, 10),
          withActionMarker("接着学下一节 D7：照 course 技能做。", "ahead"),
          null,
          2,
        ),
      ],
      ctx({
        courseSessions: { ctm: file },
        lessons: { "2026-12-23": [{ course: "ctm", id: "D7", content: "谓词" }] },
      }),
    )[0]?.rows[0];
    expect(row?.title).toBe("D7 谓词");
  });
});

describe("sessionGroups", () => {
  const metas: SessionMeta[] = [
    meta(
      "2026-11-08T09-00-00-000Z_ctrl.jsonl",
      Date.UTC(2026, 10, 8, 9, 0),
      "/skill:cycle-plan 给出今天的简报",
      null,
      4,
    ),
    meta(
      "2026-11-08T10-00-00-000Z_epp.jsonl",
      Date.UTC(2026, 10, 8, 10, 0),
      "[风格：细讲] 继续上次\n⟦xuegen:resume|epp|离散⟧",
      "离散 D2",
      9,
    ),
    meta(
      "2026-11-07T20-00-00-000Z_old.jsonl",
      Date.UTC(2026, 10, 7, 20, 0),
      "开始今天的离散数学",
      "离散 D1",
      5,
    ),
    meta("2026-11-07T18-00-00-000Z_free.jsonl", Date.UTC(2026, 10, 7, 18, 0), "帮我理解递归", null, 2),
    meta("2026-11-06T08-00-00-000Z_empty.jsonl", Date.UTC(2026, 10, 6, 8, 0), "", null, 0),
  ];

  it("groups by local day, newest first, with 今天/昨天/周X labels", () => {
    const groups = sessionGroups(metas, ctx());
    expect(groups.map((group) => group.date)).toEqual(["2026-11-08", "2026-11-07", "2026-11-06"]);
    expect(groups.map((group) => group.label)).toEqual([
      "今天 · 11-08 周日",
      "昨天 · 11-07 周六",
      "11-06 周五",
    ]);
    expect(groups[0]?.rows.map((row) => row.time)).toEqual(["10:00", "09:00"]);
  });

  it("marks the control session 总控 with the 今日简报 title", () => {
    const row = sessionGroups(metas, ctx())[0]?.rows[1];
    expect(row).toMatchObject({ kind: "control", slug: null, tag: "总控", title: "今日简报", count: 4 });
  });

  it("resolves a course session's slug, tag and 「课次 + 内容」 title", () => {
    const row = sessionGroups(metas, ctx())[0]?.rows[0];
    expect(row).toMatchObject({
      kind: "course",
      slug: "epp",
      tag: "离散",
      title: "D2 Ch2 §2.1–2.2：真值表",
      current: true,
      count: 9,
    });
  });

  it("keeps a pin-only course session a course (no remembered file)", () => {
    const row = sessionGroups(metas, ctx())[1]?.rows[0];
    // Slug unknown: the pin still says 「离散 D1」, but no lesson content can be matched.
    expect(row).toMatchObject({ kind: "course", slug: null, tag: "离散", title: "D1" });
  });

  it("finds the slug from the action marker when settings forgot the file", () => {
    const marked = meta(
      "2026-11-08T11-00-00-000Z_ctm.jsonl",
      Date.UTC(2026, 10, 8, 11, 0),
      "开始今天的 CTM 7 周\n⟦xuegen:open|ctm|CTM 7 周⟧",
      null,
      1,
    );
    const row = sessionGroups([marked], ctx({ courseSessions: {} }))[0]?.rows[0];
    expect(row).toMatchObject({ kind: "course", slug: "ctm", tag: "CTM", title: "开今天的课" });
  });

  it("uses the first line for a pin-less course session and for free sessions", () => {
    const groups = sessionGroups(metas, ctx());
    const free = groups[1]?.rows[1];
    expect(free).toMatchObject({ kind: "free", slug: null, tag: "自由", title: "帮我理解递归" });
  });

  it("strips the style tag and truncates the title at 30 chars", () => {
    const long = meta(
      "2026-11-07T12-00-00-000Z_long.jsonl",
      Date.UTC(2026, 10, 7, 12, 0),
      "[风格：大白话] 这是一条非常长的第一句话，长到三十个字肯定放不下需要被截断才行",
      null,
      1,
    );
    const row = sessionGroups([long], ctx({ current: null }))[0]?.rows[0];
    expect(row?.title).toBe("这是一条非常长的第一句话，长到三十个字肯定放不下需要被截断才…");
    expect(row?.title.length).toBe(31);
  });

  it("names an empty session 「（空会话）」", () => {
    const row = sessionGroups(metas, ctx())[2]?.rows[0];
    expect(row).toMatchObject({ kind: "free", tag: "自由", title: "（空会话）", count: 0 });
  });

  it("uses the local timezone offset for day and time", () => {
    // UTC+8: 2026-11-07T23:30Z is 11-08 07:30 local.
    const late = meta(
      "2026-11-07T23-30-00-000Z_late.jsonl",
      Date.UTC(2026, 10, 7, 23, 30),
      "深夜的问题",
      null,
      1,
    );
    const groups = sessionGroups([late], ctx({ tzOffsetMinutes: -480 }));
    expect(groups[0]?.date).toBe("2026-11-08");
    expect(groups[0]?.rows[0]?.time).toBe("07:30");
  });

  it("recognizes an older lesson by its course file path and names its lesson id", () => {
    const old = meta(
      "2026-11-06T14-00-00-000Z_ctm.jsonl",
      Date.UTC(2026, 10, 6, 14, 0),
      "开始今天的 CTM，下次起点：D1（课程文件：/v/GJY/wiki/courses/ctm.md；库根：/v/GJY）",
      null,
      13,
    );
    expect(sessionGroups([old], ctx())[0]?.rows[0]).toMatchObject({
      kind: "course",
      slug: "ctm",
      tag: "CTM",
      title: "D1",
    });
  });
});

describe("sessionGroups — a first message with a staged preface", () => {
  it("still reads the course marker in the preface, not the user's words after it", () => {
    const firstUser = withPreface(
      withActionMarker("开始今天的课", "open", { slug: "ctm", title: "CTM 7 周" }),
      "我先问个问题",
    );
    const row = sessionGroups(
      [meta("2026-11-08T11-00-00-000Z_ctm.jsonl", Date.UTC(2026, 10, 8, 11, 0), firstUser, null, 2)],
      ctx({ courseSessions: {} }),
    )[0]?.rows[0];
    expect(row).toMatchObject({ kind: "course", slug: "ctm", tag: "CTM", title: "开今天的课" });
  });
});

describe("sessionGroups — a handoff preface in front of the brief", () => {
  it("still reads the control session as 总控, not as a course or free row", () => {
    const firstUser = `/skill:cycle-plan ${withPreface(
      withActionMarker("（以下是脚本整理的昨天交接）\n\n交接内容", "handoff"),
      "给出今天的简报",
    )}`;
    const row = sessionGroups(
      [meta("2026-11-08T09-00-00-000Z_ctrl.jsonl", Date.UTC(2026, 10, 8, 9, 0), firstUser, null, 2)],
      ctx(),
    )[0]?.rows[0];
    expect(row).toMatchObject({ kind: "control", slug: null, tag: "总控", title: "今日简报" });
    expect(roleOfRow(row)).toEqual({ kind: "control" });
  });
});

describe("sessionGroups — lessons from another month", () => {
  it("finds a pin's lesson under any date when its own day has none", () => {
    const file = `${DIR}/2026-11-18T10-00-00-000Z_epp.jsonl`;
    const row = sessionGroups(
      [
        meta(
          "2026-11-18T10-00-00-000Z_epp.jsonl",
          Date.UTC(2026, 10, 18, 10, 0),
          "继续上次的课",
          "离散 D5",
          3,
        ),
      ],
      ctx({
        courseSessions: { epp: file },
        lessons: { "2026-12-07": [{ course: "epp", id: "D5", content: "集合论" }] },
      }),
    )[0]?.rows[0];
    expect(row).toMatchObject({ kind: "course", slug: "epp", title: "D5 集合论" });
  });
});

describe("sessionGroups — canvas cards session", () => {
  it("names it 制卡 and leaves the course's lesson session mapping alone", () => {
    const file = `${DIR}/2026-11-08T13-00-00-000Z_cards.jsonl`;
    const row = sessionGroups(
      [
        meta(
          "2026-11-08T13-00-00-000Z_cards.jsonl",
          Date.UTC(2026, 10, 8, 13, 0),
          withActionMarker("起草这一节的卡", "cards", { slug: "epp", title: "离散" }),
          null,
          2,
        ),
      ],
      ctx({
        courseSessions: { epp: COURSE },
        courseLessonSessions: { epp: { day: "2026-11-08", lessons: { D2: COURSE } } },
      }),
    )[0]?.rows[0];
    expect(row).toMatchObject({ kind: "course", slug: "epp", tag: "离散", title: "制卡" });
    expect(row?.file).toBe(file);
  });
});

describe("mergeLessons", () => {
  it("keeps the earlier month first and concatenates a shared date", () => {
    const older = { "2026-10-01": [{ course: "epp", id: "D1", content: "旧" }] };
    const newer = {
      "2026-10-01": [{ course: "epp", id: "D2", content: "新" }],
      "2026-11-05": [{ course: "epp", id: "D3", content: "下月" }],
    };
    const merged = mergeLessons(older, newer);
    expect(Object.keys(merged)).toEqual(["2026-10-01", "2026-11-05"]);
    expect(merged["2026-10-01"]?.map((lesson) => lesson.id)).toEqual(["D1", "D2"]);
    expect(merged["2026-11-05"]?.map((lesson) => lesson.id)).toEqual(["D3"]);
  });

  it("keeps the earlier month's lessons when only it has that date", () => {
    const merged = mergeLessons(
      { "2026-09-30": [{ course: "epp", id: "D0", content: "更早" }] },
      { "2026-11-05": [{ course: "epp", id: "D3", content: "下月" }] },
    );
    expect(merged["2026-09-30"]?.map((lesson) => lesson.id)).toEqual(["D0"]);
  });
});

describe("previousMonth", () => {
  it("steps back one month, across the year boundary", () => {
    expect(previousMonth("2026-12")).toBe("2026-11");
    expect(previousMonth("2027-01")).toBe("2026-12");
  });
});


describe("sessionGroups：旧短名靠 former 认回课程（#678）", () => {
  const oldFile = (day: number, id: number) => meta(`2026-11-0${day}T10-00-00-000Z_epp-old-${day}.jsonl`, Date.UTC(2026, 10, day, 10), "继续上次的课", `离散 D${id}`, 2);
  const formerSubjects = [{ id: "discrete", title: "证明", courses: ["epp"], former: ["离散", "离散数学"] }];
  const oldCtx = (overrides: Partial<SessionListContext> = {}) => ctx({ courseSessions: {}, courseNames: { epp: "证明" }, subjectNames: { discrete: "证明" }, subjects: formerSubjects, ...overrides });
  it("三条只带旧短名的旧对话改名前后都认到同一门课，课次一样", () => {
    const metas = [oldFile(8, 3), oldFile(7, 2), oldFile(6, 1)];
    const before = sessionGroups(metas, ctx({ courseSessions: {}, courseNames: { epp: "离散" }, subjectNames: { discrete: "离散数学" }, subjects: [{ id: "discrete", title: "离散数学", courses: ["epp"], former: [] }] })).flatMap((group) => group.rows);
    const after = sessionGroups(metas, oldCtx()).flatMap((group) => group.rows);
    expect(after.map((row) => [row.slug, row.tag])).toEqual([
      ["epp", "证明"],
      ["epp", "证明"],
      ["epp", "证明"],
    ]);
    expect(after.map((row) => row.title)).toEqual(before.map((row) => row.title));
    expect(after.every((row) => row.slug === "epp")).toBe(true);
  });
  it("别的科目现在就用这个名字时算别的科目", () => {
    const subjects = [
      { id: "a", title: "证明", courses: ["epp"], former: ["离散"] },
      { id: "b", title: "离散", courses: ["other"], former: [] },
    ];
    const row = sessionGroups([oldFile(8, 1)], oldCtx({ subjects, courseNames: { epp: "证明", other: "离散" }, subjectNames: { a: "证明", b: "离散" } })).flatMap((group) => group.rows)[0];
    expect(row?.slug).toBe("other");
  });
  it("两个科目的 former 都有这个名字：取后改名的，分不清不猜", () => {
    const tied = [
      { id: "a", title: "证明", courses: ["epp"], former: ["离散"] },
      { id: "b", title: "几何", courses: ["other"], former: ["离散"] },
    ];
    const tieRow = sessionGroups([oldFile(8, 1)], oldCtx({ subjects: tied, courseNames: { epp: "证明", other: "几何" }, subjectNames: { a: "证明", b: "几何" } })).flatMap((group) => group.rows)[0];
    expect(tieRow?.slug).toBeNull();
    const later = [
      { id: "a", title: "证明", courses: ["epp"], former: ["更早", "离散"] },
      { id: "b", title: "几何", courses: ["other"], former: ["离散", "更晚"] },
    ];
    const laterRow = sessionGroups([oldFile(8, 1)], oldCtx({ subjects: later, courseNames: { epp: "证明", other: "几何" }, subjectNames: { a: "证明", b: "几何" } })).flatMap((group) => group.rows)[0];
    expect(laterRow?.slug).toBe("epp");
  });
});
