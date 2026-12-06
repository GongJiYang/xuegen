#!/usr/bin/env node
// book-toc.mjs 的测试：node:test + node:assert，无第三方依赖。
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseToc } from "./book-toc.mjs";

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
