#!/usr/bin/env node
// SKILL.md 文字守卫：制卡牌组必须按章分，不能把卡直接写进科目牌组本身。
// node:test + node:assert，无第三方依赖；只读技能目录里的 SKILL.md。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL_MD = join(HERE, "SKILL.md");

test("SKILL.md 写明牌组按章分", async () => {
  const text = await readFile(SKILL_MD, "utf8");
  assert.ok(text.includes("牌组按章分"), "SKILL.md 应含「牌组按章分」");
});

test("SKILL.md 写明不要把卡直接写进科目牌组本身", async () => {
  const text = await readFile(SKILL_MD, "utf8");
  assert.ok(
    text.includes("不要把卡直接写进科目牌组本身"),
    "SKILL.md 应含「不要把卡直接写进科目牌组本身」",
  );
});
