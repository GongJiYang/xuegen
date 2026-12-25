#!/usr/bin/env node
// 课程技能分层：常驻规则留在 SKILL.md，建课 / 改计划 / 排期 / 页面模板挪进
// references/plan.md。这里只查位置与字节数，规则内容由逐字核对另行确认。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL = join(HERE, "SKILL.md");
const PLAN = join(HERE, "references", "plan.md");

const MOVED_HEADINGS = [
  "## 原书方式与课程骨架（新建或改计划时定）",
  "## 一页的结构",
  "## 学习周期里的课（主项 / 辅助）",
  "## 逐日排期（日期只由脚本算）",
  "## 改计划（总控会话）",
];

const TEMPLATE_SUBHEADINGS = [
  "### Overview",
  "### Key Facts",
  "### Relationships",
  "### Sources",
  "### Overall Goals",
  "### This Week",
  "### Today",
  "### Next Session",
  "### 计划表（参考，不带复选框）",
  "### Learning Record",
];

test("SKILL.md 不再含挪走的整节标题", async () => {
  const skill = await readFile(SKILL, "utf8");
  for (const heading of MOVED_HEADINGS) {
    assert.equal(
      skill.includes(`${heading}\n`),
      false,
      `SKILL.md 仍含标题「${heading}」`,
    );
  }
});

test("SKILL.md 仍含常驻规则与指向 plan.md 的引用", async () => {
  const skill = await readFile(SKILL, "utf8");
  for (const keep of [
    "## 开课顺序",
    "## 收课：打勾与抵消",
    "- **排期只是建议**",
    "- 收课时在本次 Learning Record 里写一行",
    "references/plan.md",
    "action: \"brief\"",
    "排期只是建议",
  ]) {
    assert.equal(skill.includes(keep), true, `SKILL.md 缺少「${keep}」`);
  }
});

test("SKILL.md 字节数小于 30000", async () => {
  const skill = await readFile(SKILL, "utf8");
  const bytes = Buffer.byteLength(skill, "utf8");
  assert.ok(bytes < 30000, `SKILL.md 有 ${bytes} 字节，应小于 30000`);
});

test("plan.md 含挪走的标题与关键内容", async () => {
  const plan = await readFile(PLAN, "utf8");
  assert.ok(
    plan.startsWith("# 建课、改计划与排期（总控用；课程会话一般不用读）"),
    "plan.md 第一行标题不对",
  );
  for (const heading of [
    ...MOVED_HEADINGS,
    "## course_plan 的用法",
    ...TEMPLATE_SUBHEADINGS,
  ]) {
    assert.equal(plan.includes(`${heading}\n`), true, `plan.md 缺少「${heading}」`);
  }
  assert.equal(plan.includes("course-schedule.mjs"), true, "plan.md 缺少 course-schedule.mjs");
  assert.equal(
    plan.includes("改上课星期之前先对周期页"),
    true,
    "plan.md 缺少「改上课星期之前先对周期页」",
  );
});

test("SKILL.md 开课不再自动顺延，按点名的课次讲", async () => {
  const skill = await readFile(SKILL, "utf8");
  assert.equal(skill.includes("顺延的结果照单接受"), false);
  assert.equal(skill.includes("action: \"shift\""), false, "开课第 2 步不再调 shift");
  assert.equal(skill.includes("lesson: \"<课次>\""), true);
  assert.equal(skill.includes("顺手补一两句"), true);
});


test("SKILL.md 每节课一个会话，接着学才在同一个会话里接着讲", async () => {
  const skill = await readFile(SKILL, "utf8");
  assert.equal(skill.includes("一门课一天一个会话"), false);
  assert.equal(skill.includes("每节课一个会话"), true);
  assert.equal(skill.includes("⟦xuegen:ahead⟧"), true);
  assert.equal(skill.includes("今天的另一节"), true);
  assert.equal(skill.includes("照用户说的讲"), true);
});
