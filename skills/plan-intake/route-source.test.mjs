#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRoute } from "../cycle-plan/cycle.mjs";
import { parseRouteDraft } from "./route-draft.mjs";
import { draftFromRoute, routeDiff, setMaterial, setShape, unsetMaterial } from "./route-source.mjs";

const ROUTE = `---
title: 两年学习路线
start: 2026-11-06
end: 2027-06-10
buffer_weeks: 0
---

# 学习路线

## Cycles

| 周期 | 开始 | 结束 | 主项 | 辅助（下周期主项） | 状态 |
|---|---|---|---|---|---|
| C1 | 2026-11-06 | 2026-12-24 | 离散数学、编程语言与编程范式 | 数据结构与算法、C 与系统编程 | 进行中 |
| C2 | 2026-12-25 | 2027-02-11 | 数据结构与算法、C 与系统编程 | 计算机体系结构、计算理论 | 未开始 |
| 恢复周 | 2027-02-12 | 2027-02-18 | — | — | |
| C3 | 2027-02-19 | 2027-04-08 | 计算机体系结构、计算理论 | 操作系统、并发编程 | 未开始 |
| C4 | 2027-04-09 | 2027-05-27 | 操作系统、并发编程 | 编译原理、编程语言理论 | 未开始 |

## 资料

| 科目 | 周期 | 主线 | 练习 | 课次 |
|---|---|---|---|---|
| 数据结构与算法 | C2 | 算法（第 4 版）· [[shelf/sedgewick-algorithms]] | 书里的习题 | 约 13 次课 |
| 计算理论 | C3 | Sipser 计算理论导引· raw/x.pdf | 题单 | 约 9 次课 |

## Log
`;

test("draftFromRoute：周期、周数、恢复周、资料表都从路线页读出来，结果能过 parseRouteDraft", () => {
  const draft = draftFromRoute(ROUTE, { slug: "current-route" });
  assert.equal(draft.version, 1);
  assert.equal(draft.title, "两年学习路线");
  assert.deepEqual(draft.source, { ref: "wiki/cycles/route.md" });
  assert.deepEqual(draft.cycles.map((cycle) => cycle.id), ["C1", "C2", "C3", "C4"]);
  assert.deepEqual(draft.cycles[1], {
    id: "C2",
    main: ["数据结构与算法", "C 与系统编程"],
    aux: ["计算机体系结构", "计算理论"],
  });
  assert.equal(draft.cycleWeeks, 7);
  assert.deepEqual(draft.recovery, { every: 2, weeks: 1 });
  assert.equal(draft.deepPerWeek, 4);
  assert.equal(draft.materials.length, 2);
  assert.deepEqual(draft.materials[0], {
    subject: "数据结构与算法",
    title: "算法（第 4 版）",
    shelf: "sedgewick-algorithms",
    ref: null,
    chapters: null,
    lessons: null,
    practice: "book",
  });
  assert.deepEqual(draft.materials[1], {
    subject: "计算理论",
    title: "Sipser 计算理论导引",
    shelf: null,
    ref: "raw/x.pdf",
    chapters: null,
    lessons: 9,
    practice: "list",
  });
  assert.equal(parseRouteDraft(JSON.stringify(draft)).title, "两年学习路线");
});

test("draftFromRoute：没有恢复周 → recovery null；没有 ## 资料 → 空数组；deepPerWeek 用参数；title 去引号或回退", () => {
  const text = ROUTE.replace("| 恢复周 | 2027-02-12 | 2027-02-18 | — | — | |\n", "").split("## 资料")[0];
  const draft = draftFromRoute(text, { deepPerWeek: 6 });
  assert.equal(draft.recovery, null);
  assert.equal(draft.deepPerWeek, 6);
  assert.deepEqual(draft.materials, []);
  assert.equal(draft.cycles.length, 4);

  const quoted = draftFromRoute(ROUTE.replace("title: 两年学习路线", 'title: "带引号"'), {});
  assert.equal(quoted.title, "带引号");

  const untitled = draftFromRoute(ROUTE.replace("title: 两年学习路线\n", ""), {});
  assert.equal(untitled.title, "当前路线");
});

test("setMaterial：同科目替换、没有就追加，都不改入参；shelf 和 ref 都空抛错", () => {
  const draft = draftFromRoute(ROUTE, {});
  const before = JSON.stringify(draft);
  const replaced = setMaterial(draft, {
    subject: "计算理论",
    title: "新书",
    ref: "raw/y.pdf",
    practice: "tutor",
    lessons: 3,
  });
  assert.equal(JSON.stringify(draft), before);
  assert.equal(replaced.materials.length, 2);
  assert.deepEqual(replaced.materials[1], {
    subject: "计算理论",
    title: "新书",
    shelf: null,
    ref: "raw/y.pdf",
    chapters: null,
    lessons: 3,
    practice: "tutor",
  });
  assert.equal(replaced.materials[0].title, "算法（第 4 版）");

  const added = setMaterial(draft, { subject: "操作系统", title: "OSTEP", shelf: "ostep" });
  assert.equal(added.materials.length, 3);
  assert.deepEqual(added.materials[2], {
    subject: "操作系统",
    title: "OSTEP",
    shelf: "ostep",
    ref: null,
    chapters: null,
    lessons: null,
    practice: null,
  });
  assert.equal(JSON.stringify(draft), before);
  assert.throws(() => setMaterial(draft, { subject: "操作系统", title: "OSTEP" }), /shelf|ref/);
});

test("unsetMaterial：去掉这门，没有这门时内容不变", () => {
  const draft = draftFromRoute(ROUTE, {});
  const before = JSON.stringify(draft);
  const removed = unsetMaterial(draft, "计算理论");
  assert.deepEqual(removed.materials.map((item) => item.subject), ["数据结构与算法"]);
  assert.equal(JSON.stringify(draft), before);
  const same = unsetMaterial(draft, "没有这门");
  assert.deepEqual(same, draft);
  assert.notEqual(same, draft);
});

test("setShape：只改给的键，recovery null 表示不排恢复周，不改入参；cycleWeeks 0 抛错", () => {
  const draft = draftFromRoute(ROUTE, {});
  const before = JSON.stringify(draft);

  const weeks = setShape(draft, { cycleWeeks: 8 });
  assert.equal(weeks.cycleWeeks, 8);
  assert.equal(weeks.deepPerWeek, 4);
  assert.deepEqual(weeks.recovery, { every: 2, weeks: 1 });
  assert.equal(JSON.stringify(draft), before);

  const none = setShape(draft, { recovery: null });
  assert.equal(none.recovery, null);
  assert.equal(none.cycleWeeks, 7);
  assert.equal(none.deepPerWeek, 4);

  const recovery = setShape(draft, { recovery: { every: 3, weeks: 1 } });
  assert.deepEqual(recovery.recovery, { every: 3, weeks: 1 });
  assert.equal(recovery.cycleWeeks, 7);

  const deep = setShape(draft, { deepPerWeek: 6 });
  assert.equal(deep.deepPerWeek, 6);
  assert.deepEqual(deep.recovery, { every: 2, weeks: 1 });

  assert.throws(() => setShape(draft, { cycleWeeks: 0 }), /cycleWeeks/);
  assert.throws(() => setShape(draft, { recovery: { every: 0, weeks: 1 } }), /recovery/);
  assert.equal(JSON.stringify(draft), before);
});

test("routeDiff：已开始的周期不比；主项变了进 changed、辅助没变写 null；新加和去掉按周期号", () => {
  const draft = {
    cycles: [
      { id: "C1", main: ["离散数学"], aux: ["编程语言与编程范式"] },
      { id: "C2", main: ["数据结构与算法", "C 与系统编程"], aux: ["计算机体系结构", "计算理论"] },
      { id: "C3", main: ["操作系统", "并发编程"], aux: ["操作系统", "并发编程"] },
      { id: "C5", main: ["编译原理"], aux: [] },
    ],
  };
  assert.deepEqual(routeDiff(draft, parseRoute(ROUTE)), {
    same: ["C2"],
    changed: [
      {
        id: "C3",
        main: { from: ["计算机体系结构", "计算理论"], to: ["操作系统", "并发编程"] },
        aux: null,
      },
    ],
    added: ["C5"],
    removed: ["C4"],
  });
});

test("routeDiff：辅助变了写 main null；顺序不同算变；route 为 null 全部 added", () => {
  const swapped = {
    cycles: [
      { id: "C2", main: ["数据结构与算法", "C 与系统编程"], aux: ["计算理论", "计算机体系结构"] },
    ],
  };
  assert.deepEqual(routeDiff(swapped, parseRoute(ROUTE)), {
    same: [],
    changed: [
      {
        id: "C2",
        main: null,
        aux: { from: ["计算机体系结构", "计算理论"], to: ["计算理论", "计算机体系结构"] },
      },
    ],
    added: [],
    removed: ["C3", "C4"],
  });

  const draft = {
    cycles: [
      { id: "C2", main: ["数据结构与算法"], aux: [] },
      { id: "C1", main: ["离散数学"], aux: [] },
    ],
  };
  assert.deepEqual(routeDiff(draft, null), {
    same: [],
    changed: [],
    added: ["C1", "C2"],
    removed: [],
  });
});
