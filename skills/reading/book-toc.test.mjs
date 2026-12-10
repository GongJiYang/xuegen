#!/usr/bin/env node
// book-toc.mjs 的测试：node:test + node:assert，无第三方依赖。
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseToc, sectionPages } from "./book-toc.mjs";

test("parseToc：两章三节，页码取书内页码", () => {
  const body = [
    "# Book",
    "",
    "## 目录",
    "- Ch3 量化命题逻辑 · pp.108–159",
    "  - §3.1 谓词与量词 · pp.108–121",
    "  - §3.2 量化命题的否定 · pp.122–130",
    "- Ch11 算法效率 · pp.760–790",
    "",
    "## 分段",
    "1. Ch3 pp.108–159",
    "",
  ].join("\n");
  assert.deepEqual(parseToc(body), [
    {
      label: "Ch3",
      title: "量化命题逻辑",
      from: 108,
      to: 159,
      sections: [
        { label: "§3.1", title: "谓词与量词", from: 108, to: 121 },
        { label: "§3.2", title: "量化命题的否定", from: 122, to: 130 },
      ],
    },
    {
      label: "Ch11",
      title: "算法效率",
      from: 760,
      to: 790,
      sections: [],
    },
  ]);
});

test("parseToc：单页写 p.12，半角连字符也认", () => {
  const body = ["## 目录", "- Ch1 起点 · p.12", "  - §1.1 开场 · p.12", ""].join("\n");
  assert.deepEqual(parseToc(body), [
    {
      label: "Ch1",
      title: "起点",
      from: 12,
      to: 12,
      sections: [{ label: "§1.1", title: "开场", from: 12, to: 12 }],
    },
  ]);
  const hyphen = ["## 目录", "- Ch2 半角 · pp.20-33", ""].join("\n");
  assert.deepEqual(parseToc(hyphen), [
    { label: "Ch2", title: "半角", from: 20, to: 33, sections: [] },
  ]);
});

test("parseToc：没有 ## 目录 → []", () => {
  assert.deepEqual(parseToc("# Book\n\n## 分段\n1. Ch1 pp.1–10\n"), []);
});

test("parseToc：节行在任何章行之前 → 丢掉", () => {
  const body = [
    "## 目录",
    "  - §0.1 无主的节 · pp.1–9",
    "- Ch1 第一章 · pp.1–20",
    "  - §1.1 有主的节 · pp.2–5",
    "",
  ].join("\n");
  assert.deepEqual(parseToc(body), [
    {
      label: "Ch1",
      title: "第一章",
      from: 1,
      to: 20,
      sections: [{ label: "§1.1", title: "有主的节", from: 2, to: 5 }],
    },
  ]);
});

test("parseToc：缺页码或认不出的行跳过", () => {
  const body = [
    "## 目录",
    "- Ch1 没页码",
    "- Ch2 第二章 · pp.30–40",
    "  - §2.1 没页码",
    "  - §2.2 正常 · pp.31–33",
    "乱七八糟",
    "",
  ].join("\n");
  assert.deepEqual(parseToc(body), [
    {
      label: "Ch2",
      title: "第二章",
      from: 30,
      to: 40,
      sections: [{ label: "§2.2", title: "正常", from: 31, to: 33 }],
    },
  ]);
});

const TOC = parseToc(
  [
    "## 目录",
    "- Ch1 命题逻辑 · pp.1–40",
    "  - §1.1 命题 · pp.1–10",
    "  - §1.2 逻辑等价 · pp.11–20",
    "  - §1.3 谓词 · pp.21–30",
    "  - §1.4 量词 · pp.31–40",
    "- Ch2 证明 · pp.41–100",
    "  - §2.1 直接证明 · pp.41–50",
    "  - §2.2 反证法 · pp.51–60",
    "  - §2.3 归纳法 · pp.61–70",
    "  - §2.4 强归纳 · pp.71–80",
    "  - §2.5 结构归纳 · pp.81–90",
    "- Ch3 集合 · pp.101–160",
    "  - §3.1 集合 · pp.101–110",
    "  - §3.2 运算 · pp.111–120",
    "  - §3.3 基数 · pp.121–140",
    "  - §3.4 可数 · pp.141–160",
    "- Ch4 附录 · pp.161–170",
    "",
  ].join("\n"),
);

test("sectionPages：单节与同章节范围", () => {
  assert.deepEqual(sectionPages(TOC, "§2.1–2.2"), [
    { label: "§2.1", from: 41, to: 50 },
    { label: "§2.2", from: 51, to: 60 },
  ]);
  assert.deepEqual(sectionPages(TOC, "Ch3 §3.3–3.4：多重量词"), [
    { label: "§3.3", from: 121, to: 140 },
    { label: "§3.4", from: 141, to: 160 },
  ]);
});

test("sectionPages：多段都认、目录里找不到的跳过、重复只留一份", () => {
  assert.deepEqual(sectionPages(TOC, "§2.4、§2.7"), [{ label: "§2.4", from: 71, to: 80 }]);
  assert.deepEqual(sectionPages(TOC, "§9.9"), []);
  assert.deepEqual(sectionPages(TOC, "§2.1、Ch2").map((section) => section.label), [
    "§2.1",
    "§2.2",
    "§2.3",
    "§2.4",
    "§2.5",
  ]);
});

test("sectionPages：整章、跨章范围、章下没有节用章本身", () => {
  assert.deepEqual(sectionPages(TOC, "Ch1–Ch2").map((section) => section.label), [
    "§1.1",
    "§1.2",
    "§1.3",
    "§1.4",
    "§2.1",
    "§2.2",
    "§2.3",
    "§2.4",
    "§2.5",
  ]);
  assert.deepEqual(sectionPages(TOC, "§1.4–2.1"), [
    { label: "§1.4", from: 31, to: 40 },
    { label: "§2.1", from: 41, to: 50 },
  ]);
  assert.deepEqual(sectionPages(TOC, "Ch3").map((section) => section.label), [
    "§3.1",
    "§3.2",
    "§3.3",
    "§3.4",
  ]);
  assert.deepEqual(sectionPages(TOC, "Ch4"), [{ label: "Ch4", from: 161, to: 170 }]);
});

const CTM_TOC = parseToc(
  [
    "## 目录",
    "- Ch1 起步 · pp.1–22",
    "  - §1.1 开场 · pp.1–10",
    "  - §1.2 继续 · pp.11–22",
    "- Ch2 进阶 · pp.23–106",
    "  - §2.1 章导言之后 · pp.30–45",
    "  - §2.2 第二节 · pp.46–60",
    "  - §2.4 第四节 · pp.75–90",
    "",
  ].join("\n"),
);

test("sectionPages：引用到某章第一节时带上章前几页", () => {
  assert.deepEqual(sectionPages(CTM_TOC, "Ch2"), [
    { label: "§2.1", from: 23, to: 45 },
    { label: "§2.2", from: 46, to: 60 },
    { label: "§2.4", from: 75, to: 90 },
  ]);
  assert.deepEqual(sectionPages(CTM_TOC, "§2.1–2.2"), [
    { label: "§2.1", from: 23, to: 45 },
    { label: "§2.2", from: 46, to: 60 },
  ]);
  assert.deepEqual(sectionPages(CTM_TOC, "§2.4"), [{ label: "§2.4", from: 75, to: 90 }]);
});
