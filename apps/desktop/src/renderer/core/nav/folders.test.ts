// buildFolders：课程 / 领域会话按科目归档，自建文件夹先认领，free 进「其他」。
import { describe, expect, it, vi } from "vitest";
import { buildFolders, filterFolders, lessonOnly, lessonPart, subjectFor, type CustomFolder, type Folder } from "./folders.js";
import type { DomainSource } from "./folders.js";
import type { SidebarCourse } from "./sidebar-view.js";

function groups() {
  return [
    {
      date: "2026-11-17",
      label: "今天",
      rows: [
        {
          file: "e1",
          time: "11:30",
          kind: "course" as const,
          slug: "epp",
          tag: "离散",
          title: "D5 集合",
          count: 4,
          question: null,
          current: false,
        },
        {
          file: "e2",
          time: "10:00",
          kind: "course" as const,
          slug: "epp",
          tag: "离散",
          title: "D4 逻辑",
          count: 2,
          question: null,
          current: true,
        },
        {
          file: "ctm1",
          time: "09:00",
          kind: "course" as const,
          slug: "ctm",
          tag: "CTM",
          title: "D1 范式",
          count: 3,
          question: null,
          current: false,
        },
        {
          file: "dom1",
          time: "08:30",
          kind: "domain" as const,
          slug: "discrete",
          tag: "问领域",
          title: "领域 · 离散数学",
          count: 1,
          question: null,
          current: false,
        },
        {
          file: "free1",
          time: "08:00",
          kind: "free" as const,
          slug: null,
          tag: "自由",
          title: "随手一问",
          count: 1,
          question: null,
          current: false,
        },
        {
          file: "ctrl",
          time: "07:00",
          kind: "control" as const,
          slug: null,
          tag: "总控",
          title: "今日简报",
          count: 1,
          question: null,
          current: false,
        },
      ],
    },
  ];
}

function domains(): DomainSource {
  return {
    domains: [
      { id: "discrete", title: "离散数学" },
      { id: "ctm-subject", title: "编程范式" },
    ],
    open: vi.fn(),
  };
}

const courseRows = [
  { slug: "epp", label: "离散数学（Epp, 5th ed）" },
  { slug: "ctm", label: "编程范式（CTM）" },
  { slug: "c", label: "C 语言" },
];

const tomorrowCourseRows = [
  {
    slug: "epp",
    label: "离散数学（Epp, 5th ed）",
    tomorrow: { id: "D5", content: "Ch5 §5.1：多重量词、量词顺序" },
  },
];

const courses: SidebarCourse[] = [
  { key: "course:epp", label: "离散 D5", active: true, busy: true, open: vi.fn() },
];

const custom: CustomFolder[] = [{ id: "x", name: "考研", files: ["ctm1"] }];

describe("buildFolders", () => {
  it("课程行归到科目，领域行进「其他」，today / dot 指向这一科", () => {
    const folders = buildFolders({ groups: groups(), courses, courseRows, domains: domains(), custom });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete).toBeDefined();
    expect(discrete?.name).toBe("离散数学");
    expect(discrete?.rows).toEqual([]);
    expect(discrete?.today?.label).toBe("D5");
    expect(discrete?.today?.full).toBe("离散 D5");
    expect(discrete?.today?.busy).toBe(true);
    expect(discrete?.dot).toBe("today");
    expect(folders.find((folder) => folder.key === "other")?.rows.map((row) => row.file)).toEqual(["dom1", "free1"]);
  });

  it("busyFiles 里的会话行标成 busy（#178 侧栏呼吸点）", () => {
    const folders = buildFolders({
      groups: groups(),
      courses,
      courseRows,
      domains: domains(),
      custom,
      busyFiles: ["free1"],
    });
    const rows = folders.flatMap((folder) => folder.rows);
    expect(rows.find((row) => row.file === "free1")?.busy).toBe(true);
    expect(rows.find((row) => row.file === "dom1")?.busy).toBe(false);
    expect(rows.find((row) => row.file === "ctm1")?.busy).toBe(false);
  });

  it("今天那门课的会话文件在 busyFiles 里时，今天行也标 busy（#178 3/3）", () => {
    const idle: SidebarCourse[] = [
      { key: "course:epp", label: "离散 D5", active: false, busy: false, open: vi.fn() },
    ];
    const busy = buildFolders({
      groups: groups(),
      courses: idle,
      courseRows,
      domains: domains(),
      custom: [],
      courseFiles: { epp: "e9" },
      busyFiles: ["e9"],
    });
    expect(busy.find((folder) => folder.key === "subject:discrete")?.today?.busy).toBe(true);

    const idleFolders = buildFolders({
      groups: groups(),
      courses: idle,
      courseRows,
      domains: domains(),
      custom: [],
      courseFiles: { epp: "e9" },
      busyFiles: ["e1"],
    });
    expect(idleFolders.find((folder) => folder.key === "subject:discrete")?.today?.busy).toBe(false);
  });

  it("书的会话按 bookSubjects 归到书所属的科目文件夹", () => {
    const folders = buildFolders({
      groups: [
        {
          date: "2026-11-17",
          label: "今天",
          rows: [
            {
              file: "b1",
              time: "09:00",
              kind: "book" as const,
              slug: "epp",
              tag: "书",
              title: "Epp",
              count: 1,
              question: null,
              current: false,
            },
          ],
        },
      ],
      courses: [],
      courseRows: [],
      domains: domains(),
      custom: [],
      bookSubjects: { epp: "discrete" },
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.rows.map((row) => [row.file, row.title, row.book])).toEqual([["b1", "Epp", true]]);
    expect(folders.find((folder) => folder.key === "other")).toBeUndefined();
  });

  it("没有 bookSubjects 时书行进「其他」", () => {
    const folders = buildFolders({
      groups: [
        {
          date: "2026-11-17",
          label: "今天",
          rows: [
            {
              file: "b1",
              time: "09:00",
              kind: "book" as const,
              slug: "epp",
              tag: "书",
              title: "Epp",
              count: 1,
              question: null,
              current: false,
            },
          ],
        },
      ],
      courses: [],
      courseRows: [],
      domains: domains(),
      custom: [],
    });
    const other = folders.find((folder) => folder.key === "other");
    expect(other?.rows.map((row) => [row.file, row.book])).toEqual([["b1", true]]);
  });

  it("书没有科目（null）时进「其他」", () => {
    const folders = buildFolders({
      groups: [
        {
          date: "2026-11-17",
          label: "今天",
          rows: [
            {
              file: "b1",
              time: "09:00",
              kind: "book" as const,
              slug: "models-mark-manson",
              tag: "书",
              title: "Models",
              count: 1,
              question: null,
              current: false,
            },
          ],
        },
      ],
      courses: [],
      courseRows: [],
      domains: domains(),
      custom: [],
      bookSubjects: { "models-mark-manson": null },
    });
    expect(folders.find((folder) => folder.key === "other")?.rows.map((row) => row.file)).toEqual(["b1"]);
  });

  it("课程行解析课次、日期和短主题", () => {
    const parsed = [
      {
        date: "2026-11-16",
        label: "昨天",
        rows: [
          {
            file: "d4",
            time: "09:00",
            kind: "course" as const,
            slug: "ctm",
            tag: "CTM",
            title: "D4 Ch3 §3.1–3.2：谓词、量词、否定、空真",
            count: 1,
            question: null,
            current: false,
          },
          {
            file: "d2",
            time: "08:00",
            kind: "course" as const,
            slug: "ctm",
            tag: "CTM",
            title: "D2 Ch2 §2.4 抽象机语义",
            count: 1,
            question: null,
            current: false,
          },
          {
            file: "d3",
            time: "07:00",
            kind: "course" as const,
            slug: "ctm",
            tag: "CTM",
            title: "D3",
            count: 1,
            question: null,
            current: false,
          },
        ],
      },
    ];
    const folders = buildFolders({
      groups: parsed,
      courses: [],
      courseRows: [{ slug: "ctm", label: "编程范式（CTM）" }],
      domains: null,
      custom: [],
    });
    const rows = folders.find((folder) => folder.key === "course:ctm")?.rows ?? [];
    expect(rows.map((row) => [row.lesson, row.date, row.topic])).toEqual([
      ["D4", "11-16", "谓词、量词、否定、空真"],
      ["D2", "11-16", "抽象机语义"],
      ["D3", "11-16", ""],
    ]);
  });

  it("认不出课次的课程会话进「其他」", () => {
    const folders = buildFolders({
      groups: [
        {
          date: "2026-11-17",
          label: "今天",
          rows: [
            {
              file: "n1",
              time: "09:00",
              kind: "course" as const,
              slug: "ctm",
              tag: "CTM",
              title: "开今天的课",
              count: 1,
              question: null,
              current: false,
            },
          ],
        },
      ],
      courses: [],
      courseRows: [{ slug: "ctm", label: "编程范式（CTM）" }],
      domains: null,
      custom: [],
    });
    expect(folders.map((folder) => folder.key)).toEqual(["other"]);
    expect(folders[0]?.rows.map((row) => [row.file, row.lesson, row.topic])).toEqual([["n1", null, ""]]);
  });

  it("今天的课用 courseRows 的 topic 作短主题，没给时为空", () => {
    const withTopic = buildFolders({
      groups: [],
      courses: [{ key: "course:ctm", label: "编程范式 D4", active: false, busy: false, open: vi.fn() }],
      courseRows: [
        { slug: "ctm", label: "编程范式（CTM）", topic: "Ch3 §3.5–3.7：效率、高阶编程" },
      ],
      domains: domains(),
      custom: [],
    });
    expect(withTopic.find((folder) => folder.key === "subject:ctm-subject")?.today?.topic).toBe("效率、高阶编程");
    const withoutTopic = buildFolders({
      groups: [],
      courses: [{ key: "course:ctm", label: "编程范式 D4", active: false, busy: false, open: vi.fn() }],
      courseRows: [{ slug: "ctm", label: "编程范式（CTM）" }],
      domains: domains(),
      custom: [],
    });
    expect(withoutTopic.find((folder) => folder.key === "subject:ctm-subject")?.today?.topic).toBe("");
  });

  it("自建文件夹先认领会话，科目文件夹不再含它", () => {
    const folders = buildFolders({ groups: groups(), courses, courseRows, domains: domains(), custom });
    const mine = folders.find((folder) => folder.key === "custom:x");
    expect(mine?.name).toBe("考研");
    expect(mine?.rows.map((row) => row.file)).toEqual(["ctm1"]);
    const ctm = folders.find((folder) => folder.key === "subject:ctm-subject");
    expect(ctm).toBeUndefined();
  });

  it("科目页链着的课程按 slug 归到科目，不再另建课程文件夹", () => {
    const linked: DomainSource = {
      domains: [{ id: "discrete-math", title: "离散数学", courses: ["discrete-math-epp"] }],
      open: vi.fn(),
    };
    const linkedGroups = [
      {
        date: "2026-11-17",
        label: "今天",
        rows: [
          {
            file: "d1",
            time: "09:00",
            kind: "course" as const,
            slug: "discrete-math-epp",
            tag: "离散",
            title: "D1 集合",
            count: 1,
            question: null,
            current: false,
          },
        ],
      },
    ];
    const folders = buildFolders({
      groups: linkedGroups,
      courses: [],
      courseRows: [{ slug: "discrete-math-epp", label: "离散" }],
      domains: linked,
      custom: [],
    });
    expect(folders.map((folder) => folder.key)).toEqual(["subject:discrete-math"]);
    expect(folders[0]?.name).toBe("离散数学");
    expect(folders[0]?.rows.map((row) => row.file)).toEqual(["d1"]);
    expect(folders.some((folder) => folder.name === "离散")).toBe(false);
  });

  it("没会话、今天没课的科目和课程不出现；空的自建分组保留", () => {
    const folders = buildFolders({
      groups: [],
      courses: [],
      courseRows: [{ slug: "c", label: "C 语言" }],
      domains: domains(),
      custom: [{ id: "empty", name: "考研", files: [] }],
    });
    expect(folders.map((folder) => folder.key)).toEqual(["custom:empty"]);
  });

  it("「其他」「往日总控」没有行时不出现", () => {
    const folders = buildFolders({ groups: [], courses: [], courseRows: [], domains: null, custom: [] });
    expect(folders).toEqual([]);
  });

  it("lessonPart：课程标签有课次时取最后一段，没有课次为空", () => {
    expect(lessonPart("离散 D5")).toBe("D5");
    expect(lessonPart("编程范式（CTM） D5")).toBe("D5");
    expect(lessonPart("离散")).toBe("");
  });

  it("没有课次的今天课程 today.label 为空", () => {
    const noLesson = buildFolders({
      groups: [],
      courses: [{ key: "course:epp", label: "离散", active: false, busy: false, open: vi.fn() }],
      courseRows: [{ slug: "epp", label: "离散数学（Epp, 5th ed）" }],
      domains: domains(),
      custom: [],
    });
    expect(noLesson.find((folder) => folder.key === "subject:discrete")?.today?.label).toBe("");
    const withLesson = buildFolders({
      groups: [],
      courses: [{ key: "course:epp", label: "离散 D5", active: false, busy: false, open: vi.fn() }],
      courseRows: [{ slug: "epp", label: "离散数学（Epp, 5th ed）" }],
      domains: domains(),
      custom: [],
    });
    expect(withLesson.find((folder) => folder.key === "subject:discrete")?.today?.label).toBe("D5");
  });

  it("open: 行没有课次时今天不亮蓝点", () => {
    const folders = buildFolders({
      groups: [],
      courses: [{ key: "open:epp", label: "离散", active: false, busy: false, open: vi.fn() }],
      courseRows: [{ slug: "epp", label: "离散数学（Epp, 5th ed）" }],
      domains: domains(),
      custom: [],
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.label).toBe("");
    expect(discrete?.dot).toBe("none");
  });

  it("往日总控单独成夹，当前总控不出现在侧栏", () => {
    const withYesterdayControl = [
      ...groups(),
      {
        date: "2026-11-16",
        label: "昨天",
        rows: [
          {
            file: "ctrl-old",
            time: "07:00",
            kind: "control" as const,
            slug: null,
            tag: "总控",
            title: "今日简报",
            count: 1,
            question: null,
            current: false,
          },
        ],
      },
    ];
    const folders = buildFolders({
      groups: withYesterdayControl,
      courses,
      courseRows,
      domains: domains(),
      custom,
    });
    const files = folders.flatMap((folder) => folder.rows.map((row) => row.file));
    expect(files).not.toContain("ctrl");
    const past = folders.find((folder) => folder.key === "past-control");
    expect(past?.name).toBe("往日总控");
    expect(past?.rows.map((row) => row.file)).toEqual(["ctrl-old"]);
    expect(folders[folders.length - 1]?.key).toBe("other");
  });

  it("自建文件夹、往日总控里的非课程行没有课次", () => {
    const folders = buildFolders({
      groups: [
        ...groups(),
        {
          date: "2026-11-16",
          label: "昨天",
          rows: [
            {
              file: "ctrl-old",
              time: "07:00",
              kind: "control" as const,
              slug: null,
              tag: "总控",
              title: "今日简报",
              count: 1,
              question: null,
              current: false,
            },
          ],
        },
      ],
      courses: [],
      courseRows,
      domains: null,
      custom: [{ id: "y", name: "杂项", files: ["free1"] }],
    });
    const mine = folders.find((folder) => folder.key === "custom:y")?.rows ?? [];
    expect(mine.map((row) => row.file)).toEqual(["free1"]);
    expect(mine.every((row) => row.lesson === null && row.topic === "")).toBe(true);
    const past = folders.find((folder) => folder.key === "past-control")?.rows ?? [];
    expect(past.every((row) => row.lesson === null && row.topic === "")).toBe(true);
  });

  it("lessonOnly 只留课次：最后一个空格之后", () => {
    expect(lessonOnly("编程范式（CTM） D5")).toBe("D5");
    expect(lessonOnly("离散")).toBe("离散");
  });

  it("有 today 时当天同课程的 course 行不重复列出，前一天的行还在", () => {
    const withYesterday = [
      ...groups(),
      {
        date: "2026-11-16",
        label: "昨天",
        rows: [
          {
            file: "e0",
            time: "11:30",
            kind: "course" as const,
            slug: "epp",
            tag: "离散",
            title: "D4 逻辑",
            count: 2,
            question: null,
            current: false,
          },
        ],
      },
    ];
    const folders = buildFolders({ groups: withYesterday, courses, courseRows, domains: domains(), custom: [] });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.rows.map((row) => row.file)).toEqual(["e0"]);
  });

  it("今天有课的科目排在前面", () => {
    const folders = buildFolders({ groups: groups(), courses, courseRows, domains: domains(), custom });
    const first = folders[0];
    expect(first?.key).toBe("subject:discrete");
  });

  it("今天已有该课的课程会话、标签无课次时 started 为 true", () => {
    const folders = buildFolders({
      groups: groups(),
      courses: [{ key: "course:epp", label: "离散", active: false, busy: false, open: vi.fn() }],
      courseRows,
      domains: domains(),
      custom: [],
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.started).toBe(true);
    expect(discrete?.today?.label).toBe("");
  });

  it("今天没有该课的课程会话时 started 为 false", () => {
    const folders = buildFolders({
      groups: [],
      courses: [{ key: "open:epp", label: "离散", active: false, busy: false, open: vi.fn() }],
      courseRows,
      domains: domains(),
      custom: [],
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.started).toBe(false);
  });

  it("今天有这门课的课程会话、且它就是当前会话时 started 为 true", () => {
    const folders = buildFolders({
      groups: groups(),
      courses: [{ key: "course:epp", label: "离散", active: true, busy: false, open: vi.fn() }],
      courseRows,
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.started).toBe(true);
  });

  it("当前会话就是这门课、会话列表还没收录它时 started 为 true", () => {
    const folders = buildFolders({
      groups: [],
      courses: [{ key: "course:epp", label: "离散", active: true, busy: false, open: vi.fn() }],
      courseRows,
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.started).toBe(true);
  });

  it("今天开过的课即使不在当前工作区的会话列表里，也仍算接着上课", () => {
    const folders = buildFolders({
      groups: [],
      courses: [
        { key: "course:epp", label: "离散", active: true, busy: false, open: vi.fn() },
        { key: "course:ctm", label: "编程范式", active: false, busy: false, open: vi.fn() },
      ],
      courseRows,
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    expect(folders.find((folder) => folder.key === "subject:discrete")?.today?.started).toBe(true);
    expect(folders.find((folder) => folder.key === "subject:ctm-subject")?.today?.started).toBe(true);
  });

  it("今天没课、明天有课：今日行标成明天，不亮蓝点", () => {
    const folders = buildFolders({
      groups: [],
      courses: [{ key: "open:epp", label: "离散", active: false, busy: false, open: vi.fn() }],
      courseRows: [
        {
          slug: "epp",
          label: "离散数学（Epp, 5th ed）",
          tomorrow: { id: "D5", content: "Ch5 §5.1：多重量词、量词顺序" },
        },
      ],
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.label).toBe("D5");
    expect(discrete?.today?.when).toBe("tomorrow");
    expect(discrete?.today?.topic).toBe("多重量词、量词顺序");
    expect(discrete?.dot).toBe("none");
  });

  it("明天的课：只打开会话不算开课，仍标明天", () => {
    const folders = buildFolders({
      groups: [],
      courses: [{ key: "course:epp", label: "离散 D5", active: true, busy: false, open: vi.fn() }],
      courseRows: tomorrowCourseRows,
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.when).toBe("tomorrow");
    expect(discrete?.today?.label).toBe("D5");
    expect(discrete?.today?.started).toBe(false);
    expect(discrete?.dot).toBe("none");
    expect(discrete?.today?.topic).toBe("多重量词、量词顺序");
  });

  it("明天的课：今天已有这门课的对话，算今天开课", () => {
    const folders = buildFolders({
      groups: [
        {
          date: "2026-11-17",
          label: "今天",
          rows: [
            {
              file: "e9",
              time: "11:30",
              kind: "course" as const,
              slug: "epp",
              tag: "离散",
              title: "D5 多重量词",
              count: 2,
              question: null,
              current: true,
            },
          ],
        },
      ],
      courses: [{ key: "course:epp", label: "离散 D5", active: true, busy: false, open: vi.fn() }],
      courseRows: tomorrowCourseRows,
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.when).toBe("today");
    expect(discrete?.today?.label).toBe("D5");
    expect(discrete?.today?.started).toBe(true);
    expect(discrete?.dot).toBe("today");
  });

  it("明天的课：学根正在答，算今天开课", () => {
    const folders = buildFolders({
      groups: [],
      courses: [{ key: "course:epp", label: "离散 D5", active: true, busy: false, open: vi.fn() }],
      courseRows: tomorrowCourseRows,
      domains: domains(),
      custom: [],
      today: "2026-11-17",
      courseFiles: { epp: "e9" },
      busyFiles: ["e9"],
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.when).toBe("today");
    expect(discrete?.today?.started).toBe(true);
    expect(discrete?.today?.busy).toBe(true);
  });

  it("昨天的对话不算今天开课", () => {
    const folders = buildFolders({
      groups: [
        {
          date: "2026-11-16",
          label: "昨天",
          rows: [
            {
              file: "e8",
              time: "11:30",
              kind: "course" as const,
              slug: "epp",
              tag: "离散",
              title: "D5 多重量词",
              count: 2,
              question: null,
              current: false,
            },
          ],
        },
      ],
      courses: [{ key: "course:epp", label: "离散 D5", active: true, busy: false, open: vi.fn() }],
      courseRows: tomorrowCourseRows,
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.when).toBe("tomorrow");
    expect(discrete?.today?.started).toBe(false);
  });

  it("今天有课时今日行标成今天，蓝点亮", () => {
    const folders = buildFolders({ groups: groups(), courses, courseRows, domains: domains(), custom });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.when).toBe("today");
    expect(discrete?.dot).toBe("today");
  });

  it("昨天的课程会话不算今天已开始", () => {
    const yesterday = [
      {
        date: "2026-11-16",
        label: "昨天",
        rows: [
          {
            file: "e0",
            time: "11:30",
            kind: "course" as const,
            slug: "epp",
            tag: "离散",
            title: "D4 逻辑",
            count: 2,
            question: null,
            current: false,
          },
        ],
      },
    ];
    const folders = buildFolders({
      groups: yesterday,
      // Not opened today, so the sidebar offers it as `open:` rather than a tab.
      courses: [{ key: "open:epp", label: "离散", active: false, busy: false, open: vi.fn() }],
      courseRows,
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.today?.started).toBe(false);
  });
});

describe("buildFolders 待答标记 (#196)", () => {
  it("pending 里的会话行 waiting，所在文件夹也 waiting", () => {
    const folders = buildFolders({
      groups: groups(),
      courses,
      courseRows,
      domains: domains(),
      custom,
      pending: { e2: "还继续吗？" },
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    // e2 是今天已开课的当前会话，会被 today 行吸收；用「其他」里的 free1 验证。
    expect(discrete?.waiting).toBe(false);
    const other = buildFolders({
      groups: groups(),
      courses,
      courseRows,
      domains: domains(),
      custom,
      pending: { free1: "还继续吗？" },
    }).find((folder) => folder.key === "other");
    expect(other?.waiting).toBe(true);
    expect(other?.rows.find((row) => row.file === "free1")?.waiting).toBe(true);
    expect(other?.rows.find((row) => row.file === "dom1")?.waiting).toBeUndefined();
  });
});

function searchFolders(): Folder[] {
  return [
    {
      key: "subject:discrete",
      name: "离散数学",
      custom: false,
      rows: [
        { file: "e1", title: "D5 量词", time: "11:30", current: false, lesson: "D5", date: "11-16", topic: "量词", busy: false },
        { file: "e2", title: "D4 逻辑", time: "10:00", current: true, lesson: "D4", date: "11-16", topic: "逻辑", busy: false },
      ],
      today: { label: "D5", full: "离散 D5", topic: "", busy: false, active: true, started: false, when: "today", open: vi.fn() },
      dot: "today",
      waiting: false,
    },
    {
      key: "subject:ctm",
      name: "编程范式",
      custom: false,
      rows: [{ file: "c1", title: "CTM D1", time: "09:00", current: false, lesson: "D1", date: "11-16", topic: "", busy: false }],
      today: { label: "D1", full: "编程范式 D1", topic: "", busy: false, active: false, started: false, when: "today", open: vi.fn() },
      dot: "today",
      waiting: false,
    },
  ];
}

describe("filterFolders", () => {
  it("空 query 原样返回同一个数组", () => {
    const folders = searchFolders();
    expect(filterFolders(folders, "")).toBe(folders);
    expect(filterFolders(folders, "   ")).toBe(folders);
  });

  it("「量词」只留含它的行和文件夹", () => {
    const folders = filterFolders(searchFolders(), "量词");
    expect(folders.map((folder) => folder.key)).toEqual(["subject:discrete"]);
    expect(folders[0]?.rows.map((row) => row.file)).toEqual(["e1"]);
  });

  it("不区分大小写", () => {
    const folders = filterFolders(searchFolders(), "ctm d1");
    expect(folders.map((folder) => folder.key)).toEqual(["subject:ctm"]);
    expect(folders[0]?.rows.map((row) => row.file)).toEqual(["c1"]);
  });

  it("today 行按 label / full 匹配也留", () => {
    const folders = filterFolders(searchFolders(), "离散");
    expect(folders.map((folder) => folder.key)).toEqual(["subject:discrete"]);
    expect(folders[0]?.rows).toEqual([]);
    expect(filterFolders(searchFolders(), "离散 D5").map((folder) => folder.key)).toEqual([
      "subject:discrete",
    ]);
  });

  it("没有任何匹配的文件夹去掉", () => {
    expect(filterFolders(searchFolders(), "没有这个")).toEqual([]);
  });
});

describe("subjectFor（课程会话的科目）", () => {
  const domains = {
    domains: [
      { id: "discrete", title: "离散数学", courses: ["epp"] },
      { id: "paradigms", title: "编程语言与编程范式", courses: [] },
      { id: "pl", title: "编程语言", courses: [] },
    ],
    open: vi.fn(),
  };

  it("科目页链着这门课时按 slug 找", () => {
    expect(subjectFor("epp", "Epp", domains)).toEqual({
      id: "discrete",
      title: "离散数学",
      courses: ["epp"],
    });
  });

  it("没链 slug 时按课程名前缀找科目，长标题优先", () => {
    expect(subjectFor("ctm", "编程语言与编程范式 D3", domains)?.id).toBe("paradigms");
    expect(subjectFor("ctm", "编程语言 D3", domains)?.id).toBe("pl");
  });

  it("认不出课程时给 null", () => {
    expect(subjectFor("ctm", "CTM", domains)).toBeNull();
  });

  it("还没有科目源时给 null", () => {
    expect(subjectFor("epp", "离散数学", null)).toBeNull();
  });
});

describe("buildFolders：今天这节 / 下一节只认 course.today（#492）", () => {
  const line = (overrides: Partial<NonNullable<ReturnType<typeof lineOf>>> = {}) => ({
    ...lineOf(),
    ...overrides,
  });

  function lineOf() {
    return { when: "today" as const, date: "2026-11-17", label: "L3", topic: "关系式编程" };
  }

  it("行里 Dn 与主题来自同一条：今天 L3 + L3 的主题", () => {
    const folders = buildFolders({
      groups: [],
      courses: [{ key: "course:epp", label: "离散数学（Epp, 5th ed）", active: false, busy: false, open: vi.fn() }],
      courseRows: [{ slug: "epp", label: "离散数学（Epp, 5th ed）", line: line() }],
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.todayRows?.[0]).toMatchObject({ when: "today", label: "L3", topic: "关系式编程" });
  });

  it("同科目两门课各自一行", () => {
    const folders = buildFolders({
      groups: [],
      courses: [
        { key: "course:epp", label: "离散数学（Epp, 5th ed）", active: false, busy: false, open: vi.fn() },
        { key: "open:epp-workbook", label: "离散数学练习册", active: false, busy: false, open: vi.fn() },
      ],
      courseRows: [
        { slug: "epp", label: "离散数学（Epp, 5th ed）", line: line() },
        {
          slug: "epp-workbook",
          label: "离散数学练习册",
          line: line({ label: "第2讲", topic: "集合运算" }),
        },
      ],
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.todayRows?.map((row) => row.label)).toEqual(["L3", "第2讲"]);
    expect(discrete?.todayRows?.map((row) => row.topic)).toEqual(["关系式编程", "集合运算"]);
    expect(discrete?.today?.label).toBe("L3");
  });

  it("今天排的已学完：一行给「今天上完 L2 · 下一节 L3 日期」", () => {
    const folders = buildFolders({
      groups: [],
      courses: [{ key: "course:epp", label: "离散数学（Epp, 5th ed）", active: false, busy: false, open: vi.fn() }],
      courseRows: [
        {
          slug: "epp",
          label: "离散数学（Epp, 5th ed）",
          line: { when: "none", date: null, label: "今天上完 L2", topic: "下一节 L3 12-17" },
        },
      ],
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.todayRows?.[0]).toMatchObject({ when: "none", label: "今天上完 L2", topic: "下一节 L3 12-17" });
    expect(discrete?.dot).toBe("none");
  });

  it("没有排期的课：一行写「没有排期」，不留空着的「今天」", () => {
    const folders = buildFolders({
      groups: [],
      courses: [{ key: "open:epp", label: "离散数学（Epp, 5th ed）", active: false, busy: false, open: vi.fn() }],
      courseRows: [
        {
          slug: "epp",
          label: "离散数学（Epp, 5th ed）",
          line: { when: "none", date: null, label: "没有排期", topic: "" },
        },
      ],
      domains: domains(),
      custom: [],
      today: "2026-11-17",
    });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.todayRows?.[0]).toMatchObject({ when: "none", label: "没有排期", topic: "" });
    expect(discrete?.today?.label).toBe("没有排期");
  });
});
