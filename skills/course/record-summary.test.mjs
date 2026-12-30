#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { summaryCharCount, summaryOf } from "./record-summary.mjs";

const exec = promisify(execFile);
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "record-summary.mjs");

const TABLE = [
  "<!-- xuegen:schedule:start rest=sun -->",
  "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
  "|---|---|---|---|---|",
  "| D1 | 2026-11-07（周六） | 第 1 课 | — | — |",
  "| D2 | 2026-11-08（周日） | 第 2 课 | — | — |",
  "| D3 | 2026-11-09（周一） | 第 3 课 | — | — |",
  "<!-- xuegen:schedule:end -->",
].join("\n");

const page = (record, table = TABLE) => `# 课\n\n## 计划表\n\n${table}\n\n## Learning Record\n\n${record}\n`;

const record = (heading, lines) => [`### ${heading}`, "", ...lines].join("\n");

const SUMMARY = [
  "- 学到哪：讲完了 · 两条定理都讲了，三道题答对",
  "- 还差什么：没有",
  "- 下次从哪开始：先回扣定义，再讲下一节",
];

async function withVault(files, fn) {
  const root = await mkdtemp(join(tmpdir(), "record-summary-"));
  try {
    for (const [rel, body] of Object.entries(files)) {
      const file = join(root, rel);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, body);
    }
    return await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function cli(args) {
  return exec(process.execPath, [SCRIPT, ...args], { env: { ...process.env, LC_ALL: "en_US.UTF-8" } });
}

test("summaryOf：打勾是 done，没打勾没讲完是 partial，没打勾讲完了是 unverified", () => {
  const done = summaryOf({ heading: "### 2026-11-07-01（收课：D1 · Ch1）", lines: ["完成：D1", ...SUMMARY] }, new Set(["D1", "D2"]));
  assert.deepEqual(done, {
    lesson: "D1",
    state: "done",
    reached: "两条定理都讲了，三道题答对",
    left: "没有",
    next: "先回扣定义，再讲下一节",
    verified: true,
  });
  const partial = summaryOf(
    {
      heading: "### 2026-11-07-02（收课：D2 · Ch2）",
      lines: ["- 学到哪：没讲完 · 只讲了定义", "- 还差什么：例题还没讲", "- 下次从哪开始：接着讲例题"],
    },
    new Set(["D1", "D2"]),
  );
  assert.deepEqual(partial, {
    lesson: "D2",
    state: "partial",
    reached: "只讲了定义",
    left: "例题还没讲",
    next: "接着讲例题",
    verified: true,
  });
  const unverified = summaryOf(
    {
      heading: "### 2026-11-07-03（收课：D3 · Ch3）",
      lines: ["- 学到哪：讲完了，三道题只答对两题", "- 还差什么：第三题再练", "- 下次从哪开始：先重做第三题"],
    },
    new Set(["D1", "D2", "D3"]),
  );
  assert.deepEqual(unverified, {
    lesson: "D3",
    state: "unverified",
    reached: "三道题只答对两题",
    left: "第三题再练",
    next: "先重做第三题",
    verified: true,
  });
});

test("summaryOf：加粗、半角冒号也认", () => {
  const out = summaryOf(
    {
      heading: "### 2026-11-07-01（收课：D1）",
      lines: ["完成：D1", "- **学到哪**: 讲完了 · 两条定理", "- **还差什么**: 没有", "- **下次从哪开始**: 下一节"],
    },
    new Set(["D1"]),
  );
  assert.equal(out.state, "done");
  assert.equal(out.reached, "两条定理");
  assert.equal(out.left, "没有");
  assert.equal(out.next, "下一节");
});

test("summaryOf：任意课次编号都认；没有排期表或认不出时 lesson 为 null，非周核实完成 id 算 done", () => {
  for (const [id, heading] of [
    ["L3", "### 2026-11-07-01（收课：L3 · 开头）"],
    ["第3讲", "### 2026-11-07-01（收课：第3讲 · 开头）"],
    ["W2-1", "### 2026-11-07-01（收课：W2-1 · 开头）"],
  ]) {
    const out = summaryOf({ heading, lines: SUMMARY }, new Set([id]));
    assert.equal(out.lesson, id);
    assert.equal(out.state, "unverified");
  }
  const noSchedule = summaryOf({ heading: "### 2026-11-07-01（收课：D1）", lines: ["完成：D1", ...SUMMARY] }, null);
  assert.equal(noSchedule.lesson, null);
  assert.equal(noSchedule.state, "done");
  const onlyVerify = summaryOf({ heading: "### 2026-11-07-01（收课：D1）", lines: ["完成：周核实W2", ...SUMMARY] }, null);
  assert.equal(onlyVerify.lesson, null);
  assert.equal(onlyVerify.state, "unverified");
  const unknown = summaryOf({ heading: "### 2026-11-07-01（收课：Z9）", lines: SUMMARY }, new Set(["D1"]));
  assert.equal(unknown.lesson, null);
  assert.equal(unknown.state, "unverified");
});

test("summaryOf：三句不齐、下课骨架或旧记录返回 null", () => {
  assert.equal(summaryOf({ heading: "### 2026-11-07-01（收课：D1）", lines: ["- 学到哪：讲完了 · x", "- 还差什么：没有"] }, new Set(["D1"])), null);
  assert.equal(summaryOf({ heading: "### 2026-11-07-01（下课：D1 · 小结待写）", lines: ["- 课次：D1。"] }, new Set(["D1"])), null);
  assert.equal(summaryOf({ heading: "### 2026-11-07-01（收课：D1）", lines: ["- 讲了前半。", "完成：D1"] }, new Set(["D1"])), null);
});

test("summaryOf：作答：没有，还没验证 → verified:false，行首可带 -、冒号全半角都认", () => {
  for (const line of ["作答：没有，还没验证", "- 作答：没有，还没验证", "- 作答: 没有，还没验证", "作答: 没有，还没验证"]) {
    const out = summaryOf(
      { heading: "### 2026-11-07-01（收课：D1）", lines: ["完成：D1", line, ...SUMMARY] },
      new Set(["D1"]),
    );
    assert.equal(out.verified, false, line);
  }
  const out = summaryOf(
    { heading: "### 2026-11-07-01（收课：D1）", lines: ["完成：D1", ...SUMMARY] },
    new Set(["D1"]),
  );
  assert.equal(out.verified, true);
});

test("summaryCharCount：维基链接只算显示字，公式算 1 个字", () => {
  assert.equal(summaryCharCount("[[页|字]]"), 1);
  assert.equal(summaryCharCount("[[离散数学|离散]]"), 2);
  assert.equal(summaryCharCount("$x_1+x_2+\\cdots+x_{100}$"), 1);
  assert.equal(summaryCharCount("[[页|字]]和$x+y$"), 3);
  assert.equal(summaryCharCount("两条定理都讲了，三道题答对"), 13);
});

test("CLI：课程页里读到三句对象", async () => {
  const text = page(record("2026-11-07-01（收课：D1 · Ch1 §1.1–1.4）", ["完成：D1", ...SUMMARY]));
  await withVault({ "wiki/courses/epp.md": text }, async (vault) => {
    const { stdout } = await cli(["--vault", vault, "--slug", "epp", "--id", "2026-11-07-01", "--json"]);
    assert.deepEqual(JSON.parse(stdout), {
      lesson: "D1",
      state: "done",
      reached: "两条定理都讲了，三道题答对",
      left: "没有",
      next: "先回扣定义，再讲下一节",
      verified: true,
    });
  });
});

test("CLI：记录归档到 records/YYYY-MM.md 也能读到", async () => {
  const archived = record("2026-10-07-01（收课：D1）", ["完成：D1", ...SUMMARY]);
  const text = page(record("2026-11-07-01（收课：D2）", SUMMARY));
  await withVault(
    {
      "wiki/courses/epp.md": text,
      "wiki/courses/epp/records/2026-10.md": `# 记录\n\n${archived}\n`,
    },
    async (vault) => {
      const { stdout } = await cli(["--vault", vault, "--slug", "epp", "--id", "2026-10-07-01", "--json"]);
      const out = JSON.parse(stdout);
      assert.equal(out.lesson, "D1");
      assert.equal(out.state, "done");
    },
  );
});

test("CLI：骨架、旧记录、编号不存在都输出 null 且退出码 0", async () => {
  const text = page(
    [
      record("2026-11-07-01（下课：D1 · 小结待写）", ["- 课次：D1（第 1 课）。21:30 下课。"]),
      record("2026-11-08-01（收课：D2）", ["- 讲了前半。"]),
    ].join("\n\n"),
  );
  await withVault({ "wiki/courses/epp.md": text }, async (vault) => {
    for (const id of ["2026-11-07-01", "2026-11-08-01", "2026-11-09-01"]) {
      const { stdout } = await cli(["--vault", vault, "--slug", "epp", "--id", id, "--json"]);
      assert.equal(JSON.parse(stdout), null);
    }
  });
});

test("CLI：坏 slug、坏 id、课程页不存在都中文报错且退出码非 0", async () => {
  await withVault({ "wiki/courses/epp.md": page(record("2026-11-07-01（收课：D1）", SUMMARY)) }, async (vault) => {
    for (const args of [
      ["--vault", vault, "--slug", "../x", "--id", "2026-11-07-01", "--json"],
      ["--vault", vault, "--slug", "epp", "--id", "../x", "--json"],
      ["--vault", vault, "--slug", "epp", "--id", "2026-11-07-1", "--json"],
      ["--vault", vault, "--slug", "missing", "--id", "2026-11-07-01", "--json"],
    ]) {
      await assert.rejects(cli(args), (error) => {
        assert.notEqual(error.code, 0);
        assert.match(error.stderr, /record-summary:/);
        return true;
      });
    }
  });
});

test("CLI --status：待写、已写、学了一半、没答题、不存在", async () => {
  const text = page(
    [
      record("2026-11-07-01（下课：D1 · 小结待写）", ["完成：D1", "", "- 课次：D1（第 1 课）。14:05 点了学完了；小结和仍待验证由学根补写。"]),
      record("2026-11-07-02（收课：D1 · 讲完）", ["完成：D1", ...SUMMARY]),
      record("2026-11-07-03（下课：D2 · 小结待写）", ["- 课次：D2（第 2 课）。", "- 只学了一半：还没讲完 §5.2"]),
      record("2026-11-07-04（收课：D3 · 讲完）", ["完成：D3", "- 作答：没有，还没验证", ...SUMMARY]),
    ].join("\n\n"),
  );
  await withVault({ "wiki/courses/epp.md": text }, async (vault) => {
    const status = async (id) => {
      const { stdout } = await cli(["--vault", vault, "--slug", "epp", "--id", id, "--status", "--json"]);
      return JSON.parse(stdout);
    };
    assert.deepEqual(await status("2026-11-07-01"), {
      exists: true,
      pending: true,
      done: true,
      verified: true,
      left: null,
      summary: null,
      text: "完成：D1\n\n- 课次：D1（第 1 课）。14:05 点了学完了；小结和仍待验证由学根补写。",
      feedback: null,
    });
    const written = await status("2026-11-07-02");
    assert.equal(written.exists, true);
    assert.equal(written.pending, false);
    assert.equal(written.done, true);
    assert.equal(written.verified, true);
    assert.equal(written.left, null);
    assert.equal(written.summary.state, "done");
    assert.equal(written.text, ["完成：D1", ...SUMMARY].join("\n"));
    assert.deepEqual(await status("2026-11-07-03"), {
      exists: true,
      pending: true,
      done: false,
      verified: true,
      left: "还没讲完 §5.2",
      summary: null,
      text: "- 课次：D2（第 2 课）。\n- 只学了一半：还没讲完 §5.2",
      feedback: null,
    });
    const unanswered = await status("2026-11-07-04");
    assert.equal(unanswered.exists, true);
    assert.equal(unanswered.pending, false);
    assert.equal(unanswered.done, true);
    assert.equal(unanswered.verified, false);
    assert.equal(unanswered.left, null);
    assert.equal(unanswered.summary.verified, false);
    assert.equal(unanswered.text, ["完成：D3", "- 作答：没有，还没验证", ...SUMMARY].join("\n"));
    assert.deepEqual(await status("2026-11-09-01"), {
      exists: false,
      pending: false,
      done: false,
      verified: false,
      left: null,
      summary: null,
      text: null,
      feedback: null,
    });
  });
});


test("CLI --status：feedback 从记录里读，有没有都能分辨", async () => {
  const pageText = page(
    [
      record("2026-11-07-01（收课：D1 · 讲完）", ["完成：D1", ...SUMMARY, "- 反馈：量 刚好 · 难度 吃力"]),
      record("2026-11-07-02（收课：D2 · 讲完）", ["完成：D2", ...SUMMARY]),
    ].join("\n\n"),
  );
  await withVault({ "wiki/courses/epp.md": pageText }, async (vault) => {
    const status = async (id) => {
      const { stdout } = await cli(["--vault", vault, "--slug", "epp", "--id", id, "--status", "--json"]);
      return JSON.parse(stdout);
    };
    assert.deepEqual((await status("2026-11-07-01")).feedback, { amount: "刚好", level: "吃力" });
    assert.equal((await status("2026-11-07-02")).feedback, null);
  });
});

test("summaryOf：冒号写在加粗里也认；开头不是两种之一就当没有三句", () => {
  const block = (reached) => ({
    heading: "### 2026-11-07-01（收课：第3讲 · 开头）",
    lines: ["完成：第3讲（收课）", `- **学到哪：**${reached}`, "- 还差什么：没有", "- 下次从哪开始：下一讲"],
  });
  const ids = new Set(["第3讲"]);
  assert.equal(summaryOf(block("讲完了 · 都讲了"), ids)?.state, "done");
  assert.equal(summaryOf(block("前三段"), ids), null);
});

test("CLI --status：text 读课程页和归档里的正文，去掉首尾空行", async () => {
  const body = ["完成：D1", "", "还有一句。"];
  const pageText = page([
    "### 2026-11-07-01（收课：D1）",
    "",
    "",
    ...body,
    "",
    "",
    record("2026-11-07-02（收课：D2）", ["完成：D2", ...SUMMARY]),
  ].join("\n"));
  const archived = `# 记录\n\n### 2026-10-07-01（收课：D1）\n\n${body.join("\n")}\n\n`;
  await withVault(
    {
      "wiki/courses/epp.md": pageText,
      "wiki/courses/epp/records/2026-10.md": archived,
    },
    async (vault) => {
      const status = async (id) => {
        const { stdout } = await cli(["--vault", vault, "--slug", "epp", "--id", id, "--status", "--json"]);
        return JSON.parse(stdout);
      };
      assert.equal((await status("2026-11-07-01")).text, body.join("\n"));
      assert.equal((await status("2026-10-07-01")).text, body.join("\n"));
      assert.equal((await status("2026-11-09-01")).text, null);
      const { stdout } = await cli(["--vault", vault, "--slug", "epp", "--id", "2026-11-07-02", "--json"]);
      assert.deepEqual(JSON.parse(stdout), {
        lesson: "D2",
        state: "done",
        reached: "两条定理都讲了，三道题答对",
        left: "没有",
        next: "先回扣定义，再讲下一节",
        verified: true,
      });
    },
  );
});
