import test from "node:test";
import assert from "node:assert/strict";
import { readPageMeta, featureItems } from "./sidebar.mjs";

test("readPageMeta 读出 order 与第一个一级标题", () => {
  const result = readPageMeta("---\norder: 20\n---\n# 书房\n正文");
  assert.deepEqual(result, { order: 20, title: "书房" });
});

test("没有 frontmatter 时 order 为 null，标题照读", () => {
  const result = readPageMeta("# 首页\n正文");
  assert.deepEqual(result, { order: null, title: "首页" });
});

test("frontmatter 有别的键时只认 order", () => {
  const result = readPageMeta("---\naside: false\norder: 5\n---\n\n# 甲");
  assert.deepEqual(result, { order: 5, title: "甲" });
});

test("order 不是整数时为 null", () => {
  const result = readPageMeta("---\norder: abc\n---\n# 甲");
  assert.deepEqual(result, { order: null, title: "甲" });
});

test("没有一级标题时 title 为 null，二级标题不算", () => {
  assert.deepEqual(readPageMeta("#"), { order: null, title: null });
  const result = readPageMeta("## 乙\n正文");
  assert.deepEqual(result, { order: null, title: null });
});

test("featureItems 只收有 order 的页，按 order 升序", () => {
  const items = featureItems([
    { file: "shelf.md", order: 50, title: "书房" },
    { file: "chat.md", order: 10, title: "对话区" },
    { file: "index.md", order: null, title: "首页" },
  ]);
  assert.deepEqual(items, [
    { text: "对话区", link: "/chat" },
    { text: "书房", link: "/shelf" },
  ]);
});

test("featureItems 遇到有 order 却没标题的页会抛错并带文件名", () => {
  assert.throws(
    () => featureItems([{ file: "shelf.md", order: 50, title: null }]),
    /shelf\.md/,
  );
});

test("featureItems 遇到 order 相同的两页会抛错并带两个文件名", () => {
  assert.throws(
    () =>
      featureItems([
        { file: "a.md", order: 10, title: "甲" },
        { file: "b.md", order: 10, title: "乙" },
      ]),
    (error) => error.message.includes("a.md") && error.message.includes("b.md"),
  );
});
