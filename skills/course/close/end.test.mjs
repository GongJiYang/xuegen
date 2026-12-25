#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { endStaged, insertRecord, localTime } from "./end.mjs";

const ROWS = [
  { id: "D1", date: "2026-11-09", content: "第 1 课" },
  { id: "D2", date: "2026-11-10", content: "第 2 课" },
  { id: "R1-D2", date: "2026-11-11", content: "复习：第 2 课" },
  { id: "D3", date: "2026-11-12", content: "第 3 课" },
  { id: "D4", date: "2026-11-13", content: "第 4 课" },
];

function page({ rows = ROWS, record = "### 2026-11-09-01\n\n- 讲了 §1.1。\n- 完成：D1\n\n", preamble = "" } = {}) {
  return [
    "<!-- xuegen:course-state -->",
    "",
    "# 离散数学（Epp）学习计划",
    "",
    "## 计划表（参考）",
    "",
    "<!-- xuegen:schedule:start rest=sun -->",
    "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
    "|---|---|---|---|---|",
    ...rows.map((row) => `| ${row.id} | ${row.date} | ${row.content} | — | — |`),
    "<!-- xuegen:schedule:end -->",
    "",
    "## Learning Record",
    "",
    `${preamble}${record}`,
    "## Relationships",
    "",
    "- [[subjects/discrete-math|离散数学]]",
    "",
  ].join("\n");
}

async function makeStaging({ text = page(), records = {} } = {}) {
  const root = await mkdtemp(join(tmpdir(), "course-end-"));
  const staging = join(root, ".close", "epp-20261214-090000");
  await mkdir(join(staging, "wiki", "courses", "epp", "records"), { recursive: true });
  await writeFile(
    join(staging, "manifest.json"),
    JSON.stringify({ version: 1, kind: "close", vault: join(root, "vault"), slug: "epp", subject: "discrete-math", book: null, base: {} }),
  );
  await writeFile(join(staging, "wiki", "courses", "epp.md"), text);
  for (const [name, body] of Object.entries(records)) {
    await writeFile(join(staging, "wiki", "courses", "epp", "records", name), body);
  }
  return { root, staging, file: join(staging, "wiki", "courses", "epp.md") };
}

test("endStaged：今天有课次 → 骨架插在第一条记录前，课次行带时间，next 跳过复习与已学", async () => {
  const fixture = await makeStaging();
  try {
    const out = endStaged(fixture.staging, "2026-11-10", "21:30");
    assert.deepEqual(out.lesson, { id: "D2", content: "第 2 课" });
    assert.equal(out.heading, "### 2026-11-10-01（下课：D2 · 小结待写）");
    assert.deepEqual(out.next, { id: "D3", date: "2026-11-12" });
    const text = await readFile(fixture.file, "utf8");
    assert.equal(
      text,
      page({
        record:
          "### 2026-11-10-01（下课：D2 · 小结待写）\n\n- 课次：D2（第 2 课）。21:30 下课；完成判断、小结、仍待验证由学根补写。\n\n### 2026-11-09-01\n\n- 讲了 §1.1。\n- 完成：D1\n\n",
      }),
    );
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("endStaged：当天已有 -01 → 新标题 -02；暂存 records 里的当天记录也计入", async () => {
  const fixture = await makeStaging({
    records: { "2026-11.md": "# 离散数学 · 2026 年 11 月收课记录\n\n### 2026-11-10-01\n\n- 记一笔。\n" },
  });
  try {
    const out = endStaged(fixture.staging, "2026-11-10", "09:05");
    assert.equal(out.heading, "### 2026-11-10-02（下课：D2 · 小结待写）");
    const text = await readFile(fixture.file, "utf8");
    assert.match(text, /### 2026-11-10-02（下课：D2 · 小结待写）\n\n- 课次：D2（第 2 课）。09:05 下课；/);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("endStaged：今天没有课次 → 取 nextLesson，下课后 next 是重新算的默认那节", async () => {
  const fixture = await makeStaging();
  try {
    const out = endStaged(fixture.staging, "2026-11-20", "22:00");
    assert.deepEqual(out.lesson, { id: "D2", content: "第 2 课" });
    assert.deepEqual(out.next, { id: "D3", date: "2026-11-12" });
    assert.match(await readFile(fixture.file, "utf8"), /### 2026-11-20-01（下课：D2 · 小结待写）/);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("endStaged：跳学 D9、D8 没学 → next 是下课后默认那节 D8；只剩刚下课这节 → null", async () => {
  const rows = [
    { id: "D8", date: "2026-12-14", content: "第 8 课" },
    { id: "D9", date: "2026-12-15", content: "第 9 课" },
  ];
  const fixture = await makeStaging({ text: page({ rows, record: "" }) });
  try {
    const out = endStaged(fixture.staging, "2026-12-15", "21:30", "D9");
    assert.deepEqual(out.lesson, { id: "D9", content: "第 9 课" });
    assert.deepEqual(out.next, { id: "D8", date: "2026-12-14" });
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
  const only = await makeStaging({ text: page({ rows: [rows[1]], record: "" }) });
  try {
    const out = endStaged(only.staging, "2026-12-15", "21:30", "D9");
    assert.deepEqual(out.lesson, { id: "D9", content: "第 9 课" });
    assert.equal(out.next, null);
  } finally {
    await rm(only.root, { recursive: true, force: true });
  }
});

test("endStaged：D7 正文提到 D8、D9 下课 → next 不是刚下课的 D9", async () => {
  const rows = [
    { id: "D7", date: "2026-12-10", content: "第 7 课" },
    { id: "D8", date: "2026-12-14", content: "第 8 课" },
    { id: "D9", date: "2026-12-25", content: "第 9 课" },
  ];
  const record = "### 2026-12-10-01（收课：D7）\n\n- 讲完了。\n- 完成：D7\n- 下一次：D8。\n\n";
  const fixture = await makeStaging({ text: page({ rows, record }) });
  try {
    const out = endStaged(fixture.staging, "2026-12-25", "21:30");
    assert.deepEqual(out.lesson, { id: "D9", content: "第 9 课" });
    assert.deepEqual(out.next, { id: "D8", date: "2026-12-14" });
    assert.match(await readFile(fixture.file, "utf8"), /### 2026-12-25-01（下课：D9 · 小结待写）/);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("endStaged：最后一节下课 → next 为 null", async () => {
  const fixture = await makeStaging({
    text: page({ record: "### 2026-11-09-01\n\n- 完成：D1、D2、D3\n\n" }),
  });
  try {
    const out = endStaged(fixture.staging, "2026-11-13", "18:00");
    assert.deepEqual(out.lesson, { id: "D4", content: "第 4 课" });
    assert.equal(out.next, null);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("insertRecord：Learning Record 里还没有记录时，骨架接在归档行之后，空一行", () => {
  const text = [
    "<!-- xuegen:course-state -->",
    "",
    "# 离散数学（Epp）学习计划",
    "",
    "## Learning Record",
    "",
    "- 归档：2026 年 10 月的收课记录见 [[courses/epp/records/2026-10]] · 完成：D1",
    "",
    "## Relationships",
    "",
    "- [[subjects/discrete-math|离散数学]]",
    "",
  ].join("\n");
  const out = insertRecord(text, "### 2026-11-10-01（下课：D2 · 小结待写）", "- 课次：D2（第 2 课）。21:30 下课。");
  assert.equal(
    out,
    [
      "<!-- xuegen:course-state -->",
      "",
      "# 离散数学（Epp）学习计划",
      "",
      "## Learning Record",
      "",
      "- 归档：2026 年 10 月的收课记录见 [[courses/epp/records/2026-10]] · 完成：D1",
      "",
      "### 2026-11-10-01（下课：D2 · 小结待写）",
      "",
      "- 课次：D2（第 2 课）。21:30 下课。",
      "",
      "## Relationships",
      "",
      "- [[subjects/discrete-math|离散数学]]",
      "",
    ].join("\n"),
  );
});

test("localTime：补零成 HH:MM", () => {
  assert.match(localTime(new Date(2026, 11, 14, 9, 5)), /^09:05$/);
  assert.match(localTime(new Date(2026, 11, 14, 21, 30)), /^21:30$/);
});

test("endStaged：默认取 defaultLesson，今天排的那节优先于逾期没学的", async () => {
  const rows = [
    { id: "D1", date: "2026-11-09", content: "第 1 课" },
    { id: "D2", date: "2026-11-10", content: "第 2 课" },
    { id: "D3", date: "2026-11-12", content: "第 3 课" },
  ];
  const fixture = await makeStaging({ text: page({ rows, record: "### 2026-11-09-01\n\n- 完成：D1\n\n" }) });
  try {
    const out = endStaged(fixture.staging, "2026-11-12", "21:30");
    assert.deepEqual(out.lesson, { id: "D3", content: "第 3 课" });
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("endStaged --lesson：点名哪节就写哪节，已学过的也允许；编号不存在报错且不改文件", async () => {
  const fixture = await makeStaging();
  try {
    const before = await readFile(fixture.file, "utf8");
    const out = endStaged(fixture.staging, "2026-11-10", "21:30", "D3");
    assert.deepEqual(out.lesson, { id: "D3", content: "第 3 课" });
    assert.equal(out.heading, "### 2026-11-10-01（下课：D3 · 小结待写）");
    assert.match(await readFile(fixture.file, "utf8"), /课次：D3（第 3 课）/);

    const review = await makeStaging();
    try {
      const learned = endStaged(review.staging, "2026-11-10", "21:30", "D1");
      assert.deepEqual(learned.lesson, { id: "D1", content: "第 1 课" });
    } finally {
      await rm(review.root, { recursive: true, force: true });
    }

    const missing = await makeStaging();
    try {
      const original = await readFile(missing.file, "utf8");
      assert.throws(() => endStaged(missing.staging, "2026-11-10", "21:30", "D99"), /D99/);
      assert.equal(await readFile(missing.file, "utf8"), original);
    } finally {
      await rm(missing.root, { recursive: true, force: true });
    }
    assert.notEqual(before, "");
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});
