// buildFolders：课程 / 领域会话按科目归档，自建文件夹先认领，free 进「其他」。
import { describe, expect, it, vi } from "vitest";
import { buildFolders, lessonOnly, type CustomFolder } from "./folders.js";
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

const courses: SidebarCourse[] = [
  { key: "course:epp", label: "离散 D5", active: true, busy: true, open: vi.fn() },
];

const custom: CustomFolder[] = [{ id: "x", name: "考研", files: ["ctm1"] }];

describe("buildFolders", () => {
  it("把两节课和问领域归到同一科目，today / dot / ask 都指向这一科", () => {
    const sink = domains();
    const folders = buildFolders({ groups: groups(), courses, courseRows, domains: sink, custom });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete).toBeDefined();
    expect(discrete?.name).toBe("离散数学");
    expect(discrete?.rows.map((row) => row.file)).toEqual(["dom1"]);
    expect(discrete?.today?.label).toBe("D5");
    expect(discrete?.today?.full).toBe("离散 D5");
    expect(discrete?.today?.busy).toBe(true);
    expect(discrete?.dot).toBe("today");
    discrete?.ask?.();
    expect(sink.open).toHaveBeenCalledWith("discrete");
  });

  it("自建文件夹先认领会话，科目文件夹不再含它", () => {
    const folders = buildFolders({ groups: groups(), courses, courseRows, domains: domains(), custom });
    const mine = folders.find((folder) => folder.key === "custom:x");
    expect(mine?.name).toBe("考研");
    expect(mine?.rows.map((row) => row.file)).toEqual(["ctm1"]);
    const ctm = folders.find((folder) => folder.key === "subject:ctm-subject");
    expect(ctm?.rows.map((row) => row.file)).not.toContain("ctm1");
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

  it("没有科目列表时所有 ask 都是 null", () => {
    const folders = buildFolders({ groups: groups(), courses: [], courseRows, domains: null, custom });
    expect(folders.every((folder) => folder.ask === null)).toBe(true);
    expect(folders.every((folder) => folder.today === null)).toBe(true);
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
            current: false,
          },
        ],
      },
    ];
    const folders = buildFolders({ groups: withYesterday, courses, courseRows, domains: domains(), custom: [] });
    const discrete = folders.find((folder) => folder.key === "subject:discrete");
    expect(discrete?.rows.map((row) => row.file)).toEqual(["dom1", "e0"]);
  });

  it("今天有课的科目排在前面", () => {
    const folders = buildFolders({ groups: groups(), courses, courseRows, domains: domains(), custom });
    const first = folders[0];
    expect(first?.key).toBe("subject:discrete");
  });
});
