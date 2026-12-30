import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { snapshot } from "./compare-files.mjs";
import { lectureShape, recordState, scheduleContext, sectionState } from "./compare-course.mjs";

test("lectureShape 分得清对话、讲解材料、空和别的", () => {
  const header = "---\nkind: lecture-raw\ncourse: epp\ndate: 2026-12-29\nsession: 01\n---\n\n";
  assert.equal(lectureShape(`${header}## 你\n\n开始\n\n## 学根\n\n讲了\n`), "conversation");
  assert.equal(lectureShape(`${header}学完日期：2026-12-29\n课次：D10\n主题：数列\n`), "material");
  assert.equal(lectureShape(header), "empty");
  assert.equal(lectureShape(`${header}别的写法\n`), "other");
});

const SCHEDULE_HEAD = [
  "<!-- xuegen:schedule:start rest=sun -->",
  "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
  "|---|---|---|---|---|",
];

function scheduleOf(rows) {
  return [...SCHEDULE_HEAD, ...rows.map((row) => `| ${row.id} | ${row.date} | 第 ${row.id} 课 | — | — |`), "<!-- xuegen:schedule:end -->"].join("\n");
}

function coursePage({
  rows = [
    { id: "D10", date: "2026-12-29" },
    { id: "D11", date: "2026-12-30" },
  ],
  record = "",
  keyFacts = "- 当前周：W1\n- 当前位置：第一章",
  overview = "- [ ] 目标一",
  week = "W1 · 测试｜日期范围：2026-12-28 ~ 2027-01-03",
  today = "日期：2026-12-29",
} = {}) {
  return [
    "<!-- xuegen:course-state -->",
    "",
    "# 测试课",
    "",
    "## Key Facts",
    "",
    keyFacts,
    "",
    "## Overall Goals",
    "",
    overview,
    "",
    "## This Week",
    "",
    week,
    "",
    "## Today",
    "",
    today,
    "",
    "## Next Session",
    "",
    "接着讲。",
    "",
    "## 计划表（参考）",
    "",
    scheduleOf(rows),
    "",
    "## Learning Record",
    "",
    ...(record === "" ? [] : [record, ""]),
    "## Relationships",
    "",
    "- [[subjects/s|科目]]",
    "",
  ].join("\n");
}

async function withRoots(names, filesOf, run) {
  const root = await mkdtemp(join(tmpdir(), "compare-course-"));
  try {
    for (const name of names) {
      const dir = join(root, name);
      await mkdir(join(dir, "wiki", "courses"), { recursive: true });
      await writeFile(join(dir, "wiki", "courses", "epp.md"), filesOf(name));
    }
    await run((name) => snapshot(join(root, name)));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("recordState：标题只比编号、是不是收课、课次，不比后面 AI 写的话", async () => {
  const oldRecord = "### 2026-12-29-01（收课：D10 · 旧流程写的话）\n\n- 学到哪：讲完了 · 旧\n";
  const newRecord = "### 2026-12-29-01（收课：D10 · 新流程写的完全不一样的话）\n\n- 学到哪：讲完了 · 新\n";
  await withRoots(
    ["before", "old", "new"],
    (name) => coursePage(name === "before" ? {} : { record: name === "old" ? oldRecord : newRecord }),
    (snap) => {
      const oldState = recordState(snap("before"), snap("old"), "epp", "D10");
      const newState = recordState(snap("before"), snap("new"), "epp", "D10");
      assert.deepEqual(oldState.records, [{ id: "2026-12-29-01", close: true, lesson: "D10" }]);
      assert.deepEqual(oldState, newState);
    },
  );
});

test("scheduleContext：学完这一节以后的下一节用 lessonToday 算，取今天排的那节而不是紧挨着的一行", async () => {
  const rows = [
    { id: "D8", date: "2026-12-28" },
    { id: "D9", date: "2026-12-29" },
    { id: "D11", date: "2026-12-30" },
  ];
  await withRoots(
    ["before"],
    () => coursePage({ rows }),
    (snap) => {
      const info = scheduleContext(snap("before"), "epp", "D8", "2026-12-30");
      assert.equal(info.lessonDate, "2026-12-28");
      assert.equal(info.next, "D11");
      assert.equal(info.nextDate, "2026-12-30");
    },
  );
});

test("sectionState：带 otherContent 时 AI 写的节只比有没有更新，Key Facts 只比字段名都还在", async () => {
  const base = coursePage();
  const oldPage = coursePage({ keyFacts: "- 当前周：W1（旧改）\n- 当前位置：第一章", overview: "- [ ] 目标一（旧改）" });
  const newPage = coursePage({ keyFacts: "- 当前周：W1（新改）\n- 当前位置：第一章", overview: "- [ ] 目标一（新改）" });
  const dropped = coursePage({ keyFacts: "- 当前周：W1（新改）", overview: "- [ ] 目标一（新改）" });
  await withRoots(
    ["before", "old", "new", "dropped"],
    (name) => (name === "before" ? base : name === "old" ? oldPage : name === "new" ? newPage : dropped),
    (snap) => {
      const strictOld = sectionState(snap("before"), snap("old"), "epp");
      const strictNew = sectionState(snap("before"), snap("new"), "epp");
      assert.notDeepEqual(strictOld, strictNew);
      const before = snap("before");
      const relaxedOld = sectionState(before, snap("old"), "epp", { otherContent: true });
      const relaxedNew = sectionState(before, snap("new"), "epp", { otherContent: true });
      assert.deepEqual(relaxedOld, relaxedNew);
      assert.deepEqual(relaxedOld.others["Key Facts"], { missing: [] });
      assert.equal(relaxedOld.others["Overall Goals"], true);
      const relaxedDropped = sectionState(before, snap("dropped"), "epp", { otherContent: true });
      assert.deepEqual(relaxedDropped.others["Key Facts"], { missing: ["当前位置"] });
    },
  );
});
