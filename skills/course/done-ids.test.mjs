import { test } from "node:test";
import assert from "node:assert/strict";
import { doneValue, knownIdsOf, parseDoneIds } from "./done-ids.mjs";

const known = (...ids) => new Set(ids);

test("parseDoneIds：没有排期表时按分隔符切开，括号内容与首尾标点、加粗都去掉", () => {
  assert.deepEqual(parseDoneIds("D7（收课）"), ["D7"]);
  assert.deepEqual(parseDoneIds("L3 (partial)"), ["L3"]);
  assert.deepEqual(parseDoneIds("D7（收课（含讲评））"), ["D7"]);
  assert.deepEqual(parseDoneIds("**D7**"), ["D7"]);
  assert.deepEqual(parseDoneIds("D7, D8"), ["D7", "D8"]);
  assert.deepEqual(parseDoneIds("D7；D8"), ["D7", "D8"]);
  assert.deepEqual(parseDoneIds("D7/D8"), ["D7", "D8"]);
  assert.deepEqual(parseDoneIds("第1讲、第2讲"), ["第1讲", "第2讲"]);
  assert.deepEqual(parseDoneIds("W2-1 W2-2"), ["W2-1", "W2-2"]);
  assert.deepEqual(parseDoneIds("R1-L1"), ["R1-L1"]);
  assert.deepEqual(parseDoneIds("D7。"), ["D7"]);
  assert.deepEqual(parseDoneIds("D7，D7"), ["D7"]);
  assert.deepEqual(parseDoneIds(""), []);
  assert.deepEqual(parseDoneIds("、；-"), []);
  assert.deepEqual(parseDoneIds(undefined), []);
});

test("parseDoneIds：有排期表时只保留表里有的 id", () => {
  const ids = known("L1", "L2", "L3");
  assert.deepEqual(parseDoneIds("L1、L3", ids), ["L1", "L3"]);
  assert.deepEqual(parseDoneIds("L1、D99、全部", ids), ["L1"]);
  assert.deepEqual(parseDoneIds("全部", ids), []);
  assert.deepEqual(parseDoneIds("第3讲", known("第1讲", "第2讲")), []);
  assert.deepEqual(parseDoneIds("R1-L1", known("L1", "R1-L1")), ["R1-L1"]);
  assert.deepEqual(parseDoneIds("L1", known()), ["L1"]);
});

test("doneValue：行首「完成」的常见写法都认", () => {
  const lines = [
    "完成：D7",
    "完成: D7",
    "- 完成：D7",
    "* 完成: D7",
    "+ 完成：D7",
    "  - 完成：D7",
    "**完成**：D7",
    "- **完成**：D7",
    "- **完成:** D7",
    "- **完成**：D7（收课）",
    "1. 完成：D7",
    "1、完成：D7",
  ];
  for (const line of lines) {
    assert.deepEqual(parseDoneIds(doneValue(line) ?? ""), ["D7"], line);
  }
});

test("doneValue：不是行首的「完成」、未完成 / 已完成 / 完成条件都不算", () => {
  const lines = [
    "- 未完成：D6",
    "- 已完成：D6",
    "  * 未完成: D6",
    "完成条件：D6 能复述",
    "……这节完成：D6",
    "(完成：D6)",
    "> 完成：D6",
    "| 完成：D6 |",
    "完成后：D6",
    "完成 D6",
    "完成：",
    "",
  ];
  for (const line of lines) assert.equal(doneValue(line), null, line);
});

test("knownIdsOf：排期表所有行 id，含复习行，不含机动", () => {
  const rows = [
    { id: "L1", kind: "new" },
    { id: "R1-L1", kind: "review" },
    { id: "机动", kind: "flex" },
  ];
  assert.deepEqual([...knownIdsOf(rows)].sort(), ["L1", "R1-L1"]);
  assert.equal(knownIdsOf(null), null);
  assert.equal(knownIdsOf(undefined), null);
  assert.equal(knownIdsOf([]).size, 0);
});
