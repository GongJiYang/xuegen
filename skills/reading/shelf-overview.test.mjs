#!/usr/bin/env node
// shelf-overview.mjs 的测试：node:test + node:assert，无第三方依赖。
// 每个测试在 os.tmpdir() 下建临时 Wiki，不触碰真实库。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { overview } from "./shelf-overview.mjs";
import { parseDays, parseRest, planSchedule, renderTable } from "../course/course-schedule.mjs";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "shelf-overview.mjs");

const TODAY = "2026-11-23";
const BOOK_LINK = "原书见 [[shelf/book|Test Book]]";

// 测试书页：三段（1–20、21–25、26–40）→ 5 块（每块 ≤ 10 页）；
// position 1：第 1 块已读（记录 11-20）；target 11-24。
function bookPage({
  status = "reading",
  slot = "planned",
  position = 1,
  extraFm = "",
  records = true,
  afterReads = [],
} = {}) {
  const fm = [
    "kind: book",
    `slot: ${slot}`,
    "order: 1",
    `status: ${status}`,
    'title: "Test Book"',
    'short: "TB"',
    "started: 2026-11-20",
  ];
  if (position !== null) fm.push(`position: ${position}`);
  fm.push("target: 2026-11-24");
  if (extraFm !== "") fm.push(extraFm);
  const body = [
    "# Test Book",
    "",
    "## 分段",
    "1. Ch1 §1.1–1.2 pp.1–20",
    "2. Ch1 §1.3 pp.21–25",
    "3. Ch2 §2.1–2.2 pp.26–40",
    "",
    "## 不读",
    "Ch2 §2.3 pp.41–50（后续周期 C2 算法）· Ch3 pp.51 起（后续周期 C3 计算理论）",
    "",
    ...(afterReads.length === 0 ? [] : ["## 课后读", ...afterReads, ""]),
    "## 读书记录",
    ...(records ? ["- 2026-11-20: 第 1 段 Ch1 §1.1–1.2 pp.1–10 读完"] : []),
    "",
  ];
  return `---\n${fm.join("\n")}\n---\n\n${body.join("\n")}`;
}

// 课程页：三个课次排进 mon,wed 的上课日（D1 11-16、D2 11-18、D3 11-23），
// Learning Record 记过 D1。写法照 skills/cycle-plan/cycle.test.mjs 的 courseText。
const SUN = parseRest("sun");
const C_DAYS = parseDays("mon,wed", SUN);
const C_ROWS = planSchedule(
  [
    { content: "a", material: "Book §1.1–1.2" },
    { content: "b", material: "Book §1.3（§2.1 略读）" },
    { content: "c", material: "Book Ch2 §2.1–2.2" },
  ],
  { start: "2026-11-16", end: "2026-12-31", rest: SUN, days: C_DAYS, reviews: "anki" },
);

const COURSE_AFTER_READS = [
  "- [ ] §1.1–1.2 · pp.3–5、8 · c · 2026-11-17",
  "- [x] §1.3 · pp.21–22 · c · 2026-11-19 · 读于 2026-11-20",
];

function courseText(firstLine, afterReads = []) {
  return [
    "# 课",
    "",
    firstLine,
    "",
    ...(afterReads.length === 0 ? [] : ["## 课后读", "", ...afterReads, ""]),
    "## 计划表",
    "",
    renderTable(C_ROWS, SUN, C_DAYS, "anki"),
    "",
    "## Learning Record",
    "",
    "### 2026-11-16-01",
    "完成：D1",
    "",
  ].join("\n");
}

// 停用课：同样链着测试书、有排期，但 ## Key Facts 里写了「- 状态：停用」——不该算主课。
function archivedCourseText(firstLine) {
  return [
    "# 课",
    "",
    firstLine,
    "",
    "## Key Facts",
    "- 状态：停用（2026-11-15，改成书房导读 [[shelf/book]]）",
    "",
    "## 计划表",
    "",
    renderTable(C_ROWS, SUN, C_DAYS, "anki"),
    "",
    "## Learning Record",
    "",
  ].join("\n");
}

// 相邻两节共用边界页（pp.9 两节都有）的书页：自读块按「来自哪一段」归节。
function edgePage({ slot = "planned" } = {}) {
  const fm = [
    "kind: book",
    `slot: ${slot}`,
    "order: 1",
    "status: reading",
    'title: "Edge Book"',
    'short: "EB"',
    "started: 2026-11-20",
    "position: 0",
  ];
  if (slot === "guided") fm.push("days: mon,wed", "subject: x");
  const body = ["# Edge Book", "", "## 分段", "1. Ch1 上 pp.1–9", "2. Ch1 下 pp.9–15", ""];
  return `---\n${fm.join("\n")}\n---\n\n${body.join("\n")}`;
}

// 临时库：wiki/shelf + 两门课。c 链着测试书，other 不链（不该出现在结果里）。
async function makeVault() {
  const vault = await mkdtemp(join(tmpdir(), "shelf-overview-test-"));
  await mkdir(join(vault, "wiki", "shelf"), { recursive: true });
  await mkdir(join(vault, "wiki", "courses"), { recursive: true });
  await writeFile(join(vault, "wiki", "courses", "c.md"), courseText(BOOK_LINK, COURSE_AFTER_READS));
  await writeFile(join(vault, "wiki", "courses", "other.md"), courseText("别的课，不链书"));
  return vault;
}

async function writeBook(vault, text) {
  await writeFile(join(vault, "wiki", "shelf", "book.md"), text);
}

test("overview：横轴、章节、自读块、课次、课后读、不读", async () => {
  const vault = await makeVault();
  try {
    await writeBook(vault, bookPage());
    const result = await overview(vault, "book", TODAY);
    assert.equal(result.slug, "book");
    assert.equal(result.title, "Test Book");
    assert.equal(result.short, "TB");
    assert.equal(result.slot, "planned");
    assert.equal(result.status, "reading");
    assert.equal(result.today, TODAY);
    assert.deepEqual(result.axis, { from: 1, to: 40 });
    assert.deepEqual(result.chapters, [
      { label: "Ch1", page: 1 },
      { label: "Ch2", page: 26 },
    ]);
    assert.equal(result.nowPage, 11);
    assert.equal(result.target, "2026-11-24");
    assert.equal(result.targetPage, 25);

    assert.equal(result.sections.length, 3);
    assert.deepEqual(result.sections[0].blocks, {
      total: 2,
      read: 1,
      first: "2026-11-20",
      last: "2026-11-23",
      today: { index: 2, from: 11, to: 20 },
    });
    assert.deepEqual(result.sections[1].blocks, {
      total: 1,
      read: 0,
      first: "2026-11-24",
      last: "2026-11-24",
      today: null,
    });
    assert.deepEqual(result.sections[2].blocks, {
      total: 2,
      read: 0,
      first: "2026-11-25",
      last: "2026-11-26",
      today: null,
    });

    // D2 没学，今天 11-23（周一，上课日）开课顺延一个上课日：D2 → 11-23、D3 → 11-25。
    assert.deepEqual(result.sections[0].lessons, [
      {
        course: "c",
        id: "D1",
        date: "2026-11-16",
        plannedDate: "2026-11-16",
        done: true,
        skim: false,
      },
    ]);
    assert.deepEqual(result.sections[1].lessons, [
      {
        course: "c",
        id: "D2",
        date: "2026-11-23",
        plannedDate: "2026-11-18",
        done: false,
        skim: false,
      },
    ]);
    assert.deepEqual(result.sections[2].lessons, [
      {
        course: "c",
        id: "D2",
        date: "2026-11-23",
        plannedDate: "2026-11-18",
        done: false,
        skim: true,
      },
      {
        course: "c",
        id: "D3",
        date: "2026-11-25",
        plannedDate: "2026-11-23",
        done: false,
        skim: false,
      },
    ]);
    for (const section of result.sections) {
      for (const lesson of section.lessons) assert.notEqual(lesson.course, "other");
    }

    assert.deepEqual(result.sections[0].afterReads, [
      {
        index: 1,
        label: "§1.1–1.2",
        pages: "3–5、8",
        ranges: [
          { from: 3, to: 5 },
          { from: 8, to: 8 },
        ],
        course: "c",
        date: "2026-11-17",
        done: false,
        readOn: null,
      },
    ]);
    assert.deepEqual(result.sections[1].afterReads, [
      {
        index: 2,
        label: "§1.3",
        pages: "21–22",
        ranges: [{ from: 21, to: 22 }],
        course: "c",
        date: "2026-11-19",
        done: true,
        readOn: "2026-11-20",
      },
    ]);
    assert.deepEqual(result.sections[2].afterReads, []);
    assert.deepEqual(result.coreRead, [{ from: 21, to: 22 }]);
    assert.deepEqual(result.skips, [
      { title: "Ch2 §2.3", from: 41, to: 50, dest: "C2 算法" },
      { title: "Ch3", from: 51, to: null, dest: "C3 计算理论" },
    ]);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：书页 `## 课后读` 的行不再挂到节上（课后读在课程页）", async () => {
  const vault = await makeVault();
  try {
    await writeFile(
      join(vault, "wiki", "courses", "c.md"),
      courseText(BOOK_LINK, []),
    );
    await writeBook(
      vault,
      bookPage({
        afterReads: [
          "- [ ] §1.1–1.2 · pp.3–5、8 · c · 2026-11-17",
          "- [x] §1.3 · pp.21–22 · c · 2026-11-19 · 读于 2026-11-20",
        ],
      }),
    );
    const result = await overview(vault, "book", TODAY);
    for (const section of result.sections) assert.deepEqual(section.afterReads, []);
    assert.deepEqual(result.coreRead, []);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：排队书的日期按 queueEnds 串接，从今天起", async () => {
  const vault = await makeVault();
  try {
    await writeBook(vault, bookPage({ status: "queued", position: null, records: false }));
    const result = await overview(vault, "book", TODAY);
    assert.equal(result.status, "queued");
    assert.equal(result.sections[0].blocks.read, 0);
    assert.equal(result.sections[0].blocks.today, null);
    // 库里没有在读的计划内书：第 1 块从今天 11-23 起，第 5 块排到 11-27。
    assert.equal(result.sections[0].blocks.first, "2026-11-23");
    assert.equal(result.sections[0].blocks.last, "2026-11-24");
    assert.equal(result.sections[2].blocks.first, "2026-11-26");
    assert.equal(result.sections[2].blocks.last, "2026-11-27");
    assert.equal(result.nowPage, 1);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：暂停书的未读块没有日期，today 为 null", async () => {
  const vault = await makeVault();
  try {
    await writeBook(vault, bookPage({ status: "paused" }));
    const result = await overview(vault, "book", TODAY);
    assert.equal(result.status, "paused");
    assert.equal(result.sections[0].blocks.read, 1);
    assert.equal(result.sections[0].blocks.first, "2026-11-20");
    assert.equal(result.sections[0].blocks.last, null);
    assert.equal(result.sections[0].blocks.today, null);
    assert.equal(result.sections[1].blocks.first, null);
    assert.equal(result.sections[1].blocks.last, null);
    assert.equal(result.sections[1].blocks.today, null);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：导读书一段一块，不按 10 页切", async () => {
  const vault = await makeVault();
  try {
    await writeBook(vault, bookPage({ slot: "guided", extraFm: "days: mon,wed\nsubject: x" }));
    const result = await overview(vault, "book", TODAY);
    assert.equal(result.slot, "guided");
    for (const section of result.sections) assert.equal(section.blocks.total, 1);
    assert.equal(result.sections[0].blocks.read, 1);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

// pace: segments 的自读书：`## 分段` 一行就是一块（与 bookshelf.mjs selfChunks 一致）。
// 相邻两段共用边界页 17，position 2：前两段已读。
function pacedPage({ paced = true } = {}) {
  const fm = [
    "kind: book",
    "slot: free",
    "status: reading",
    'title: "Paced Book"',
    'short: "PB"',
    "started: 2026-11-20",
    "position: 2",
  ];
  if (paced) fm.push("pace: segments");
  const body = [
    "# Paced Book",
    "",
    "## 分段",
    "1. Ch1 §1.1 pp.6–17",
    "2. Ch1 §1.2 pp.17–28",
    "3. Ch2 §2.1 pp.29–45",
    "",
    "## 读书记录",
    "- 2026-11-21: 第 1 段 Ch1 §1.1 pp.6–17 读完",
    "- 2026-11-22: 第 2 段 Ch1 §1.2 pp.17–28 读完",
    "",
  ];
  return `---\n${fm.join("\n")}\n---\n\n${body.join("\n")}`;
}

test("overview：pace: segments 的自读书一段一块，不按 10 页切", async () => {
  const vault = await makeVault();
  try {
    await writeBook(vault, pacedPage());
    const result = await overview(vault, "book", TODAY);
    assert.equal(result.slot, "free");
    for (const section of result.sections) assert.equal(section.blocks.total, 1);
    assert.equal(result.sections[0].blocks.read, 1);
    assert.equal(result.sections[1].blocks.read, 1);
    assert.equal(result.sections[2].blocks.read, 0);
    assert.equal(result.nowPage, 29);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：自读书没写 pace 仍按 10 页切", async () => {
  const vault = await makeVault();
  try {
    await writeBook(vault, pacedPage({ paced: false }));
    const result = await overview(vault, "book", TODAY);
    assert.equal(result.sections[0].blocks.total, 2);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：停用的课不算主课", async () => {
  const vault = await makeVault();
  try {
    await writeBook(vault, bookPage());
    await writeFile(
      join(vault, "wiki", "courses", "old.md"),
      archivedCourseText(BOOK_LINK),
    );
    const result = await overview(vault, "book", TODAY);
    for (const section of result.sections) {
      for (const lesson of section.lessons) assert.notEqual(lesson.course, "old");
    }
    // 没停用的课照旧出现（别把课次全筛没了）。
    assert.deepEqual(
      result.sections[0].lessons.map((lesson) => lesson.course),
      ["c"],
    );
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：相邻两节共用边界页时，自读块按分段归节", async () => {
  const vault = await makeVault();
  try {
    await writeFile(join(vault, "wiki", "shelf", "edge.md"), edgePage());
    const result = await overview(vault, "edge", TODAY);
    assert.equal(result.sections.length, 2);
    assert.equal(result.sections[0].blocks.total, 1);
    assert.equal(result.sections[1].blocks.total, 1);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：导读书相邻两节共用边界页时，也是一节一块", async () => {
  const vault = await makeVault();
  try {
    await writeFile(join(vault, "wiki", "shelf", "edge.md"), edgePage({ slot: "guided" }));
    const result = await overview(vault, "edge", TODAY);
    assert.equal(result.slot, "guided");
    assert.equal(result.sections[0].blocks.total, 1);
    assert.equal(result.sections[1].blocks.total, 1);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("CLI：overview --json 与函数结果一致；书页不存在退 1；不改文件", async () => {
  const vault = await makeVault();
  try {
    const bookFile = join(vault, "wiki", "shelf", "book.md");
    await writeFile(bookFile, bookPage());
    const expected = await overview(vault, "book", TODAY);
    const { stdout } = await run("node", [
      SCRIPT,
      "overview",
      vault,
      "book",
      "--today",
      TODAY,
      "--json",
    ]);
    assert.deepEqual(JSON.parse(stdout), expected);

    await assert.rejects(
      run("node", [SCRIPT, "overview", vault, "missing", "--json"]),
      (error) => {
        assert.equal(error.code, 1);
        assert.match(error.stderr, /书页不存在/);
        return true;
      },
    );

    // 只读：跑完两页文件逐字不变。
    assert.equal(await readFile(bookFile, "utf8"), bookPage());
    assert.equal(
      await readFile(join(vault, "wiki", "courses", "c.md"), "utf8"),
      courseText(BOOK_LINK, COURSE_AFTER_READS),
    );
    assert.equal(
      await readFile(join(vault, "wiki", "courses", "other.md"), "utf8"),
      courseText("别的课，不链书"),
    );
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：带 ## 目录 的书页解析 toc，不带则为 []", async () => {
  const vault = await makeVault();
  try {
    await writeBook(vault, bookPage());
    const plain = await overview(vault, "book", TODAY);
    assert.deepEqual(plain.toc, []);

    const withToc = `${bookPage()}\n## 目录\n\n- Ch1 第一章 · pp.1–20\n  - §1.1 小节 · pp.1–10\n`;
    await writeBook(vault, withToc);
    const parsed = await overview(vault, "book", TODAY);
    assert.deepEqual(parsed.toc, [
      {
        label: "Ch1",
        title: "第一章",
        from: 1,
        to: 20,
        sections: [{ label: "§1.1", title: "小节", from: 1, to: 10 }],
      },
    ]);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

// 跟课读的测试书：目录两章各两节（§1.2 故意不写节标题），分段写法和目录不同。
const COURSE_TOC = [
  "## 目录",
  "- Ch1 第一章 · pp.1–40",
  "  - §1.1 起步 · pp.1–20",
  "  - §1.2 · pp.21–40",
  "- Ch2 第二章 · pp.41–80",
  "  - §2.1 Defining practical languages · pp.41–60",
  "  - §2.2 语言内核 · pp.61–80",
  "",
].join("\n");

const COURSE_SEGMENTS = [
  "## 分段",
  "1. Ch1 §1.1–1.2 pp.1–40",
  "2. Ch2 §2.1–2.3 pp.41–80",
  "",
].join("\n");

function courseBookPage({ mode = "course", toc = COURSE_TOC, segments = COURSE_SEGMENTS } = {}) {
  const fm = [
    "kind: book",
    "slot: planned",
    "order: 1",
    "status: reading",
    'title: "Course Book"',
    'short: "CB"',
    "started: 2026-11-20",
    "position: 0",
    `mode: ${mode}`,
  ];
  const body = ["# Course Book", "", segments, toc];
  return `---\n${fm.join("\n")}\n---\n\n${body.join("\n")}`;
}

// 课程页：只有一行排期，材料列原文写进去。
function oneLessonCourse(material) {
  const rows = planSchedule(
    [{ content: "a", material }],
    { start: "2026-11-16", end: "2026-12-31", rest: SUN, days: C_DAYS, reviews: "anki" },
  );
  return [
    "# 课",
    "",
    BOOK_LINK,
    "",
    "## 计划表",
    "",
    renderTable(rows, SUN, C_DAYS, "anki"),
    "",
    "## Learning Record",
    "",
  ].join("\n");
}

test("overview：跟课读的书按 ## 目录 出节，不出自读块", async () => {
  const vault = await makeVault();
  try {
    await writeBook(vault, courseBookPage());
    const result = await overview(vault, "book", TODAY);
    assert.deepEqual(
      result.sections.map((section) => section.title),
      [
        "Ch1 §1.1 起步",
        "Ch1 §1.2",
        "Ch2 §2.1 Defining practical languages",
        "Ch2 §2.2 语言内核",
      ],
    );
    assert.deepEqual(
      result.sections.map((section) => [section.index, section.from, section.to]),
      [
        [1, 1, 20],
        [2, 21, 40],
        [3, 41, 60],
        [4, 61, 80],
      ],
    );
    for (const section of result.sections) {
      assert.deepEqual(section.blocks, {
        total: 0,
        read: 0,
        first: null,
        last: null,
        today: null,
      });
    }
    assert.equal(result.nowPage, null);
    assert.deepEqual(result.axis, { from: 1, to: 80 });
    assert.deepEqual(result.chapters, [
      { label: "Ch1", page: 1 },
      { label: "Ch2", page: 41 },
    ]);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：自读的书仍按 ## 分段 出节", async () => {
  const vault = await makeVault();
  try {
    await writeBook(vault, courseBookPage({ mode: "self" }));
    const result = await overview(vault, "book", TODAY);
    assert.deepEqual(
      result.sections.map((section) => section.title),
      ["Ch1 §1.1–1.2", "Ch2 §2.1–2.3"],
    );
    assert.equal(result.sections[0].blocks.total, 4);
    assert.equal(result.sections[1].blocks.total, 4);
    assert.equal(result.nowPage, 1);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：跟课读的书没有 ## 目录 时退回分段，仍不出自读块", async () => {
  const vault = await makeVault();
  try {
    await writeBook(vault, courseBookPage({ toc: "" }));
    const result = await overview(vault, "book", TODAY);
    assert.deepEqual(
      result.sections.map((section) => [section.title, section.from, section.to]),
      [
        ["Ch1 §1.1–1.2", 1, 40],
        ["Ch2 §2.1–2.3", 41, 80],
      ],
    );
    for (const section of result.sections) assert.equal(section.blocks.total, 0);
    assert.equal(result.nowPage, null);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：课次材料列的「；」之后也解析，略读仍只算略读", async () => {
  const vault = await makeVault();
  try {
    const toc = [
      "## 目录",
      "- Ch1 表达式 · pp.1–40",
      "  - §1.1 起步 · pp.1–20",
      "- Ch2 状态 · pp.41–90",
      "  - §2.2 单赋值 · pp.41–60",
      "  - §2.3 内核语言 · pp.61–90",
      "",
    ].join("\n");
    await writeFile(
      join(vault, "wiki", "courses", "c.md"),
      oneLessonCourse("Epp Ch1 §1.1；Ch2 §2.2（略读 §2.3）"),
    );
    await writeBook(vault, courseBookPage({ toc }));
    const result = await overview(vault, "book", TODAY);
    assert.deepEqual(
      result.sections.map((section) => section.lessons.map((lesson) => [lesson.id, lesson.skim])),
      [[["D1", false]], [["D1", false]], [["D1", true]]],
    );
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("overview：材料列只写裸章号时挂到该章每一节", async () => {
  const vault = await makeVault();
  try {
    const toc = [
      "## 目录",
      "- Ch3 记忆 · pp.81–120",
      "  - §3.1 短时 · pp.81–100",
      "  - §3.2 长时 · pp.101–120",
      "- Ch4 学习 · pp.121–160",
      "  - §4.1 练习 · pp.121–160",
      "",
    ].join("\n");
    await writeFile(join(vault, "wiki", "courses", "c.md"), oneLessonCourse("Ch3"));
    await writeBook(vault, courseBookPage({ toc }));
    const result = await overview(vault, "book", TODAY);
    assert.deepEqual(
      result.sections.map((section) => section.lessons.map((lesson) => lesson.skim)),
      [[false], [false], []],
    );
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});
