import { test } from "node:test";
import assert from "node:assert/strict";
import { AFTER_READ_DAY_CAP, afterReadParts } from "./after-plan.mjs";

const TODAY = "2026-11-16";

test("afterReadParts：一节 12 页当天读完", () => {
  assert.equal(AFTER_READ_DAY_CAP, 20);
  assert.deepEqual(afterReadParts([{ label: "§2.1", from: 41, to: 52 }], TODAY), [
    { label: "§2.1", pages: "41–52", date: TODAY },
  ]);
});

test("afterReadParts：两节超 20 页拆两份，第二份第二天", () => {
  assert.deepEqual(
    afterReadParts(
      [
        { label: "§3.3", from: 121, to: 135 },
        { label: "§3.4", from: 136, to: 149 },
      ],
      TODAY,
    ),
    [
      { label: "§3.3", pages: "121–135", date: TODAY },
      { label: "§3.4", pages: "136–149", date: "2026-11-17" },
    ],
  );
});

test("afterReadParts：三节 8+8+8 → 当天两节、第二天一节", () => {
  assert.deepEqual(
    afterReadParts(
      [
        { label: "§1.1", from: 1, to: 8 },
        { label: "§1.2", from: 9, to: 16 },
        { label: "§1.3", from: 17, to: 24 },
      ],
      TODAY,
    ),
    [
      { label: "§1.1–1.2", pages: "1–16", date: TODAY },
      { label: "§1.3", pages: "17–24", date: "2026-11-17" },
    ],
  );
});

test("afterReadParts：单节 45 页按页切成三份", () => {
  assert.deepEqual(afterReadParts([{ label: "§3.3", from: 121, to: 165 }], TODAY), [
    { label: "§3.3（1/3）", pages: "121–140", date: TODAY },
    { label: "§3.3（2/3）", pages: "141–160", date: "2026-11-17" },
    { label: "§3.3（3/3）", pages: "161–165", date: "2026-11-18" },
  ]);
});

test("afterReadParts：装不下的节先收尾，单节超 20 页再按页切", () => {
  assert.deepEqual(
    afterReadParts(
      [
        { label: "§1.1", from: 1, to: 10 },
        { label: "§1.2", from: 11, to: 35 },
      ],
      TODAY,
    ),
    [
      { label: "§1.1", pages: "1–10", date: TODAY },
      { label: "§1.2（1/2）", pages: "11–30", date: "2026-11-17" },
      { label: "§1.2（2/2）", pages: "31–35", date: "2026-11-18" },
    ],
  );
});

test("afterReadParts：不连续的两节写顿号，空输入返回空", () => {
  assert.deepEqual(
    afterReadParts(
      [
        { label: "§2.4", from: 71, to: 80 },
        { label: "§2.7", from: 101, to: 110 },
      ],
      TODAY,
    ),
    [{ label: "§2.4、§2.7", pages: "71–80、101–110", date: TODAY }],
  );
  assert.deepEqual(afterReadParts([], TODAY), []);
});

test("afterReadParts：同一章连续节合成范围，换章或断号用顿号", () => {
  assert.deepEqual(
    afterReadParts(
      [
        { label: "§1.15", from: 15, to: 19 },
        { label: "§1.16", from: 20, to: 24 },
        { label: "§1.17", from: 25, to: 29 },
        { label: "§2.1", from: 30, to: 34 },
      ],
      TODAY,
    ),
    [{ label: "§1.15–1.17、§2.1", pages: "15–34", date: TODAY }],
  );
  assert.deepEqual(
    afterReadParts(
      [
        { label: "§2.4", from: 71, to: 75 },
        { label: "§2.7", from: 91, to: 95 },
      ],
      TODAY,
    ),
    [{ label: "§2.4、§2.7", pages: "71–75、91–95", date: TODAY }],
  );
  assert.deepEqual(afterReadParts([{ label: "§3.1–3.3", from: 31, to: 50 }], TODAY), [
    { label: "§3.1–3.3", pages: "31–50", date: TODAY },
  ]);
});
