#!/usr/bin/env node
// papers.mjs 的测试：使用 node:test + node:assert，无第三方依赖。
// 每个测试在 os.tmpdir() 下建临时 Wiki（wiki/knowledge/sources/ + raw/papers/ 假 PDF），
// 不触碰真实库，也不跑 jj（临时库不是 jj 仓库，committed 一律 "skipped"）。
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { paperSlug } from "./papers.mjs";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "papers.mjs");

// 真实库布局：<vault>/{raw,wiki}；论文页在 wiki/knowledge/sources/，PDF 放 raw/papers/。
async function makeVault() {
  const dir = await mkdtemp(join(tmpdir(), "papers-test-"));
  TMP.push(dir);
  await mkdir(join(dir, "wiki", "knowledge", "sources"), { recursive: true });
  await mkdir(join(dir, "raw", "papers"), { recursive: true });
  await writeFile(join(dir, "raw", "papers", "x.pdf"), "%PDF-1.4 fake\n", "utf8");
  return dir;
}

const TMP = [];
after(async () => {
  for (const dir of TMP.splice(0)) await rm(dir, { recursive: true, force: true });
});

// expectFail: true 时命令必须非零退出，且 stderr 以 "papers: " 开头。
// 成功 / 失败的判断放在 try 外面——assert.fail 写在 try 里会被同一个 catch 吞掉。
async function p(args, { expectFail = false } = {}) {
  let result;
  try {
    const { stdout } = await run("node", [SCRIPT, ...args], { encoding: "utf8" });
    result = { ok: true, code: 0, stdout, stderr: "" };
  } catch (error) {
    result = { ok: false, code: error.code ?? 1, stderr: error.stderr ?? "", stdout: error.stdout ?? "" };
  }
  const margin = result.ok ? result.stdout : result.stderr;
  if (expectFail && result.ok) assert.fail(`期望失败但成功：${args.join(" ")}\n${margin}`);
  if (!expectFail && !result.ok) assert.fail(`期望成功却失败：${args.join(" ")}\n${margin}`);
  if (expectFail) assert.ok(result.stderr.startsWith("papers: "), `stderr 缺 papers: 前缀：${result.stderr}`);
  return result;
}

async function jsonP(args, opts = {}) {
  const { stdout } = await p([...args, "--json"], opts);
  return JSON.parse(stdout);
}

// 用 add 命令收一篇论文，返回 slug。
async function addPaper(vault, title, extra = []) {
  const out = await jsonP([
    "add", vault, "--title", title, "--file", "raw/papers/x.pdf", ...extra,
  ]);
  return out.slug;
}

async function readPaper(vault, slug) {
  return readFile(join(vault, "wiki", "knowledge", "sources", `${slug}.md`), "utf8");
}

// ---- slug 生成（纯函数）----

test("paperSlug：标题转小写、非 a-z0-9 连成 -、截 60", () => {
  assert.equal(
    paperSlug("Attention Is All You Need", "2026-12-03"),
    "2026-12-03-attention-is-all-you-need",
  );
  assert.equal(
    paperSlug("BERT: Pre-training of Deep Bidirectional Transformers!", "2026-12-03"),
    "2026-12-03-bert-pre-training-of-deep-bidirectional-transformers",
  );
  const long = "a".repeat(80);
  assert.equal(paperSlug(long, "2026-12-03"), `2026-12-03-${"a".repeat(60)}`);
});

test("paperSlug：纯中文标题用 paper", () => {
  assert.equal(paperSlug("中文 标题", "2026-12-03"), "2026-12-03-paper");
  assert.equal(paperSlug("！！！", "2026-12-03"), "2026-12-03-paper");
});

// ---- add ----

test("add：生成的页面内容（frontmatter 各字段、# 标题、## 要点）", async () => {
  const vault = await makeVault();
  const out = await jsonP([
    "add", vault,
    "--title", "Attention Is All You Need",
    "--file", "raw/papers/x.pdf",
    "--url", "https://arxiv.org/abs/1706.03762",
    "--authors", "Vaswani et al.",
    "--year", "2017",
    "--pages", "15",
    "--today", "2026-12-03",
  ]);
  assert.equal(out.slug, "2026-12-03-attention-is-all-you-need");
  assert.equal(out.path, "wiki/knowledge/sources/2026-12-03-attention-is-all-you-need.md");
  assert.equal(out.committed, "skipped");
  const text = await readFile(join(vault, out.path), "utf8");
  assert.equal(
    text,
    "---\n" +
      "kind: paper\n" +
      "status: inbox\n" +
      "priority: medium\n" +
      'mode: ""\n' +
      'cards: "off"\n' +
      'title: "Attention Is All You Need"\n' +
      'authors: "Vaswani et al."\n' +
      'year: "2017"\n' +
      'url: "https://arxiv.org/abs/1706.03762"\n' +
      'file: "raw/papers/x.pdf"\n' +
      "pages: 15\n" +
      "added: 2026-12-03\n" +
      'read: ""\n' +
      "---\n" +
      "\n" +
      "# Attention Is All You Need\n" +
      "\n" +
      "## 要点\n" +
      "\n" +
      "（还没读）\n",
  );
});

test("add：默认 priority medium、cards off；可选字段缺省写 \"\"", async () => {
  const vault = await makeVault();
  const slug = await addPaper(vault, "Some Paper", ["--today", "2026-12-03"]);
  const text = await readPaper(vault, slug);
  assert.match(text, /^priority: medium$/m);
  assert.match(text, /^cards: "off"$/m);
  assert.match(text, /^authors: ""$/m);
  assert.match(text, /^year: ""$/m);
  assert.match(text, /^url: ""$/m);
  assert.match(text, /^pages: ""$/m);
});

test("add：同 slug 再收失败；--file 不在库里失败", async () => {
  const vault = await makeVault();
  await addPaper(vault, "Same Title", ["--today", "2026-12-03"]);
  const again = await p([
    "add", vault, "--title", "Same Title", "--file", "raw/papers/x.pdf",
    "--today", "2026-12-03",
  ], { expectFail: true });
  assert.match(again.stderr, /已存在/);
  const missing = await p([
    "add", vault, "--title", "No Pdf", "--file", "raw/papers/nope.pdf",
    "--today", "2026-12-03",
  ], { expectFail: true });
  assert.match(missing.stderr, /先把 PDF 放进库里/);

  // 库外路径：绝对路径与带 .. 的（绕一圈又回库里也不算库内）都拒。
  const absPdf = join(vault, "raw", "papers", "x.pdf");
  for (const bad of [absPdf, `../${basename(vault)}/raw/papers/x.pdf`]) {
    const escaped = await p([
      "add", vault, "--title", "Escaped", "--file", bad, "--today", "2026-12-03",
    ], { expectFail: true });
    assert.match(escaped.stderr, /先把 PDF 放进库里/);
  }
  // 指向目录而不是文件也拒。
  await p([
    "add", vault, "--title", "Dir", "--file", "raw/papers", "--today", "2026-12-03",
  ], { expectFail: true });
});

test("add：缺 --title / --file 失败；--priority、--cards、--pages 非法失败", async () => {
  const vault = await makeVault();
  await p(["add", vault, "--file", "raw/papers/x.pdf"], { expectFail: true });
  await p(["add", vault, "--title", "T"], { expectFail: true });
  await p(["add", vault, "--title", "T", "--file", "raw/papers/x.pdf", "--priority", "bad"], { expectFail: true });
  await p(["add", vault, "--title", "T", "--file", "raw/papers/x.pdf", "--cards", "bad"], { expectFail: true });
  await p(["add", vault, "--title", "T", "--file", "raw/papers/x.pdf", "--pages", "abc"], { expectFail: true });
  await p(["add", vault, "--title", "T", "--file", "raw/papers/x.pdf", "--pages", "-3"], { expectFail: true });
});

test("add：--priority high --cards on 写进 frontmatter；中文标题 slug 用 paper", async () => {
  const vault = await makeVault();
  const slug = await addPaper(vault, "中文标题", [
    "--priority", "high", "--cards", "on", "--today", "2026-12-03",
  ]);
  assert.equal(slug, "2026-12-03-paper");
  const text = await readPaper(vault, slug);
  assert.match(text, /^priority: high$/m);
  assert.match(text, /^cards: "on"$/m);
});

// ---- list ----

test("list：inbox 按 priority → added 升序 → slug；done 按 read 降序；dropped 不列；非论文页忽略", async () => {
  const vault = await makeVault();
  // 没有 frontmatter 的普通登记页（照 2026-11-05-ctm.md 的写法），list 应忽略、不报错。
  await writeFile(
    join(vault, "wiki", "knowledge", "sources", "2026-11-05-ctm.md"),
    "# CTM 笔记\n\n普通登记页，没有 frontmatter。\n",
    "utf8",
  );
  // 有 frontmatter 但不是 kind: paper 的页同样忽略。
  await writeFile(
    join(vault, "wiki", "knowledge", "sources", "other.md"),
    "---\nkind: book\ntitle: \"X\"\n---\n\n# X\n",
    "utf8",
  );

  const args = (title, extra) => ["--title", title, "--file", "raw/papers/x.pdf", ...extra];
  await jsonP(["add", vault, ...args("Low New", ["--priority", "low", "--today", "2026-12-02"])]);
  await jsonP(["add", vault, ...args("High New", ["--priority", "high", "--today", "2026-12-02"])]);
  await jsonP(["add", vault, ...args("Mid One", ["--today", "2026-12-01"])]);
  await jsonP(["add", vault, ...args("High Old", ["--priority", "high", "--today", "2026-12-01"])]);
  await jsonP(["add", vault, ...args("Low Old", ["--priority", "low", "--today", "2026-12-01"])]);
  const dropped = await addPaper(vault, "Dropped One", ["--today", "2026-12-01"]);
  await jsonP(["drop", vault, dropped]);

  // 两篇读完：read 晚的排前面。
  const doneOld = await addPaper(vault, "Done Old", ["--today", "2026-12-01"]);
  const doneNew = await addPaper(vault, "Done New", ["--today", "2026-12-01"]);
  const digestFile = join(vault, "digest.md");
  await writeFile(digestFile, "读过，要点若干。\n", "utf8");
  await jsonP(["done", vault, doneOld, "--mode", "self", "--text-file", digestFile, "--today", "2026-12-01"]);
  await jsonP(["done", vault, doneNew, "--mode", "proxy", "--text-file", digestFile, "--today", "2026-12-05"]);

  const out = await jsonP(["list", vault]);
  assert.deepEqual(
    out.inbox.map((item) => item.slug),
    [
      "2026-12-01-high-old",
      "2026-12-02-high-new",
      "2026-12-01-mid-one",
      "2026-12-01-low-old",
      "2026-12-02-low-new",
    ],
  );
  assert.deepEqual(
    out.done.map((item) => item.slug),
    [doneNew, doneOld],
  );
  const all = [...out.inbox, ...out.done].map((item) => item.slug);
  assert.ok(!all.includes(dropped), "dropped 不出现在 list");
  assert.ok(!all.includes("2026-11-05-ctm"), "无 frontmatter 的登记页被忽略");
  assert.ok(!all.includes("other"), "kind 不是 paper 的页被忽略");
  // 每项字段齐全
  const item = out.inbox.find((entry) => entry.slug === "2026-12-01-high-old");
  assert.deepEqual(item, {
    slug: "2026-12-01-high-old",
    title: "High Old",
    authors: "",
    year: "",
    url: "",
    file: "raw/papers/x.pdf",
    pages: null,
    priority: "high",
    cards: "off",
    mode: "",
    added: "2026-12-01",
    read: "",
  });
});

test("list：文字输出分「待读」「读完」两段，行内带优先级、页数、收进日期", async () => {
  const vault = await makeVault();
  const slug = await addPaper(vault, "Queued Paper", [
    "--priority", "high", "--pages", "15", "--today", "2026-12-03",
  ]);
  const doneSlug = await addPaper(vault, "Finished Paper", ["--today", "2026-12-01"]);
  const digestFile = join(vault, "digest.md");
  await writeFile(digestFile, "要点。\n", "utf8");
  await jsonP(["done", vault, doneSlug, "--mode", "self", "--text-file", digestFile, "--today", "2026-12-02"]);

  const { stdout } = await p(["list", vault]);
  assert.match(stdout, /待读\nhigh Queued Paper（15 页 · 2026-12-03 收进来）/);
  assert.match(stdout, /读完\nmedium Finished Paper（\? 页 · 2026-12-01 收进来）/);
});

// ---- done / show ----

test("done：要点整节替换，show 的 digest 等于写入内容；status/mode/read 落 frontmatter", async () => {
  const vault = await makeVault();
  const slug = await addPaper(vault, "Attention Paper", ["--today", "2026-12-03"]);
  // 要点后面再挂一节，done 只动 ## 要点、保留后面的节。
  const file = join(vault, "wiki", "knowledge", "sources", `${slug}.md`);
  await writeFile(file, `${await readFile(file, "utf8")}\n## 备注\n\n留着。\n`, "utf8");

  const digestFile = join(vault, "digest.md");
  const digest = "- 要点一：自注意力取代循环\n- 要点二：位置编码\n\n小结：全靠注意力。";
  await writeFile(digestFile, `${digest}\n`, "utf8");

  const out = await jsonP(["done", vault, slug, "--mode", "proxy", "--text-file", digestFile, "--today", "2026-12-05"]);
  assert.deepEqual(out, { slug, mode: "proxy", read: "2026-12-05", committed: "skipped" });

  const text = await readPaper(vault, slug);
  assert.match(text, /^status: done$/m);
  assert.match(text, /^mode: "proxy"$/m);
  assert.match(text, /^read: "2026-12-05"$/m);
  assert.ok(text.includes(`## 要点\n\n${digest}\n`), "要点正文原样写入");
  assert.ok(text.includes("## 备注\n\n留着。"), "要点后面的节保留");
  assert.ok(!text.includes("（还没读）"), "占位文字被替换掉");

  const show = await jsonP(["show", vault, slug]);
  assert.equal(show.slug, slug);
  assert.equal(show.digest, digest);
  assert.equal(show.status, "done");
  assert.equal(show.mode, "proxy");
  assert.equal(show.read, "2026-12-05");
  assert.equal(show.priority, "medium");
});

test("done：只能对 inbox；再 done、dropped、--mode 非法、空文件、缺参数都失败", async () => {
  const vault = await makeVault();
  const digestFile = join(vault, "digest.md");
  await writeFile(digestFile, "要点。\n", "utf8");
  const emptyFile = join(vault, "empty.md");
  await writeFile(emptyFile, "  \n\n", "utf8");

  const slug = await addPaper(vault, "Once", ["--today", "2026-12-03"]);
  await jsonP(["done", vault, slug, "--mode", "self", "--text-file", digestFile, "--today", "2026-12-04"]);
  await p(["done", vault, slug, "--mode", "self", "--text-file", digestFile], { expectFail: true });

  const fresh = await addPaper(vault, "Fresh", ["--today", "2026-12-03"]);
  await p(["done", vault, fresh, "--mode", "bad", "--text-file", digestFile], { expectFail: true });
  await p(["done", vault, fresh, "--mode", "self", "--text-file", emptyFile], { expectFail: true });
  await p(["done", vault, fresh, "--mode", "self", "--text-file", join(vault, "nope.md")], { expectFail: true });
  await p(["done", vault, fresh, "--text-file", digestFile], { expectFail: true });
  await p(["done", vault, fresh, "--mode", "self"], { expectFail: true });

  const dropped = await addPaper(vault, "Dropped", ["--today", "2026-12-03"]);
  await jsonP(["drop", vault, dropped]);
  await p(["done", vault, dropped, "--mode", "self", "--text-file", digestFile], { expectFail: true });
});

// ---- priority / cards / drop ----

test("priority / cards / drop：改字段写回；非法值失败", async () => {
  const vault = await makeVault();
  const slug = await addPaper(vault, "Fields", ["--today", "2026-12-03"]);

  const pri = await jsonP(["priority", vault, slug, "--set", "high"]);
  assert.equal(pri.slug, slug);
  assert.equal(pri.priority, "high");
  assert.equal(pri.committed, "skipped");
  assert.match(await readPaper(vault, slug), /^priority: high$/m);
  await p(["priority", vault, slug, "--set", "urgent"], { expectFail: true });
  await p(["priority", vault, slug], { expectFail: true });

  const cards = await jsonP(["cards", vault, slug, "--set", "on"]);
  assert.equal(cards.slug, slug);
  assert.equal(cards.cards, "on");
  assert.match(await readPaper(vault, slug), /^cards: "on"$/m);
  await p(["cards", vault, slug, "--set", "yes"], { expectFail: true });

  const drop = await jsonP(["drop", vault, slug]);
  assert.equal(drop.slug, slug);
  assert.equal(drop.committed, "skipped");
  assert.match(await readPaper(vault, slug), /^status: dropped$/m);
});

// ---- show / 杂项 ----

test("show：未读页的 digest 是占位文字；slug 不存在或不是论文页失败", async () => {
  const vault = await makeVault();
  const slug = await addPaper(vault, "Unread", ["--today", "2026-12-03"]);
  const show = await jsonP(["show", vault, slug]);
  assert.equal(show.digest, "（还没读）");
  assert.equal(show.status, "inbox");

  await p(["show", vault, "no-such-slug"], { expectFail: true });
  // 有 frontmatter 但不是论文的页。
  await writeFile(
    join(vault, "wiki", "knowledge", "sources", "2026-11-05-ctm.md"),
    "# CTM 笔记\n\n没有 frontmatter。\n",
    "utf8",
  );
  await p(["show", vault, "2026-11-05-ctm"], { expectFail: true });
});

test("写入后重读 frontmatter：字符串字段带双引号、pages 是数字", async () => {
  const vault = await makeVault();
  const slug = await addPaper(vault, "Quoted Title", [
    "--authors", "A & B", "--year", "2020", "--pages", "7", "--today", "2026-12-03",
  ]);
  const text = await readPaper(vault, slug);
  for (const key of ["title", "authors", "year", "url", "file", "mode", "cards", "read"]) {
    assert.match(text, new RegExp(`^${key}: "`, "m"), `${key} 应带双引号`);
  }
  assert.match(text, /^pages: 7$/m);
  assert.match(text, /^added: 2026-12-03$/m);
  assert.match(text, /^status: inbox$/m);
  assert.match(text, /^priority: medium$/m);
});
