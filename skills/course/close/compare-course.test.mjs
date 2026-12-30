import { test } from "node:test";
import assert from "node:assert/strict";
import { lectureShape } from "./compare-course.mjs";

test("lectureShape 分得清对话、讲解材料、空和别的", () => {
  const header = "---\nkind: lecture-raw\ncourse: epp\ndate: 2026-12-29\nsession: 01\n---\n\n";
  assert.equal(lectureShape(`${header}## 你\n\n开始\n\n## 学根\n\n讲了\n`), "conversation");
  assert.equal(lectureShape(`${header}学完日期：2026-12-29\n课次：D10\n主题：数列\n`), "material");
  assert.equal(lectureShape(header), "empty");
  assert.equal(lectureShape(`${header}别的写法\n`), "other");
});
