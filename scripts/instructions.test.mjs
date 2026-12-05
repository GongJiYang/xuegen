// instructions.md 是每轮都带的总说明：守住 12-05 审计删掉的旧规矩不再回来。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const text = readFileSync(new URL("../instructions.md", import.meta.url), "utf8");

test("不再指向已不存在的看板路径与旧流程", () => {
  assert.doesNotMatch(text, /`wiki\/courses\.md`/);
  assert.doesNotMatch(text, /`wiki\/courses\.html`/);
  assert.doesNotMatch(text, /写入前解锁/);
  assert.doesNotMatch(text, /渐进阅读/);
  assert.doesNotMatch(text, /摘录/);
});

test("要求全程中文，且不读源码、不打印环境变量", () => {
  assert.match(text, /全程用中文/);
  assert.match(text, /不读学根自己的程序源码/);
  assert.match(text, /不打印环境变量/);
});

test("技能文字里不写学根源码路径", () => {
  const reading = readFileSync(new URL("../skills/reading/SKILL.md", import.meta.url), "utf8");
  assert.doesNotMatch(reading, /apps\/desktop\/src/);
});
