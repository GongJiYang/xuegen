import { test } from "node:test";
import assert from "node:assert/strict";
import { INTENTIONAL_DIFFERENCES, tableText } from "./compare-finish.mjs";

test("有意不同的清单：每条都写 id、什么情况下、为什么、旧的怎样新的怎样", () => {
  assert.equal(INTENTIONAL_DIFFERENCES.length, 5);
  for (const entry of INTENTIONAL_DIFFERENCES) {
    assert.equal(typeof entry.id, "string");
    assert.notEqual(entry.id, "");
    assert.equal(typeof entry.when, "string");
    assert.notEqual(entry.when, "");
    assert.equal(typeof entry.why, "string");
    assert.notEqual(entry.why, "");
    assert.ok(entry.old !== null && typeof entry.old === "object" && Object.keys(entry.old).length > 0);
    assert.ok(entry.new !== null && typeof entry.new === "object" && Object.keys(entry.new).length > 0);
  }
});

test("人看的输出是一张逐项表，末尾写结果", () => {
  const result = {
    ok: true,
    items: [
      { id: "done", name: "这节课", old: { done: true, partial: false }, new: { done: true, partial: false }, same: true, expected: true },
    ],
  };
  const text = tableText(result);
  assert.match(text, /^\| id \| 项 \| 旧 \| 新 \| 一样 \| 符合预期 \|/);
  assert.match(text, /done/);
  assert.match(text, /这节课/);
  assert.match(text, /清单以外没有不同/);
  const bad = tableText({ ...result, ok: false });
  assert.match(bad, /有清单以外或没对上的不同/);
});
