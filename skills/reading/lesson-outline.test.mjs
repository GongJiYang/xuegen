import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { lessonOutline, outlineFromXml } from "./lesson-outline.mjs";

const run = promisify(execFile);
const SCRIPT = fileURLToPath(new URL("./lesson-outline.mjs", import.meta.url));

const FONTS = [
  '<fontspec id="0" size="15" family="TimesLTStd" color="#231f20"/>',
  '<fontspec id="1" size="20" family="KievitOT" color="#00acef"/>',
  '<fontspec id="2" size="26" family="MathematicalPiLTStd-3" color="#231f20"/>',
];

const BASIC_XML = `<pdf2xml>
<page number="287" position="absolute" top="0" left="0" height="1188" width="918">
\t${FONTS.join("\n\t")}
<text top="40" left="100" width="300" height="17" font="0">5.1 Sequences 263</text>
<text top="504" left="266" width="142" height="23" font="1"><i><b>Product Notation</b></i></text>
<text top="540" left="100" width="600" height="17" font="0">The notation for the product of a sequence of numbers is analogous …</text>
<text top="600" left="100" width="200" height="17" font="0"><b>Example 5.1.11</b> Computing Products</text>
<text top="650" left="100" width="300" height="30" font="2">Long Math Heading</text>
<text top="700" left="300" width="30" height="30" font="2">∏</text>
</page>
</pdf2xml>`;

const SECTION_51 = [{ label: "§5.1", from: 264, to: 270 }];

test("outlineFromXml：抽大字号小标题与例题，丢掉页眉、数学字体与符号", () => {
  assert.deepEqual(outlineFromXml(BASIC_XML, { offset: 23, sections: SECTION_51 }), {
    items: [
      { page: 264, kind: "heading", title: "Product Notation", section: "§5.1" },
      { page: 264, kind: "example", title: "Example 5.1.11 Computing Products", section: "§5.1" },
    ],
  });
});

test("outlineFromXml：fontspec 跨页沿用；NFKC、实体、折行、同字体并排、编号小标题", () => {
  const xml = `<pdf2xml>
<page number="288" height="1000">
\t${FONTS.join("\n\t")}
<text top="100" left="100" width="200" height="23" font="1">Eﬃciency</text>
<text top="180" left="100" width="200" height="23" font="1">buﬀer</text>
<text top="260" left="100" width="220" height="17" font="0"><b>4.5.3 Lazy streams</b></text>
<text top="320" left="100" width="220" height="17" font="0"><b>4.5.4 Buffers &amp; Streams</b></text>
<text top="380" left="100" width="50" height="23" font="1">Split</text>
<text top="381" left="160" width="90" height="23" font="1">Heading</text>
<text top="460" left="100" width="90" height="23" font="1">Wrapped</text>
<text top="488" left="100" width="70" height="23" font="1">Title</text>
<text top="540" left="100" width="600" height="17" font="0">Body words fill this line so body font stays at fifteen points.</text>
<text top="700" left="100" width="200" height="23" font="1">Repeated Heading</text>
</page>
<page number="289" height="1000">
<text top="110" left="100" width="600" height="17" font="0">Another page of body words keeps the body font at fifteen points.</text>
<text top="700" left="100" width="200" height="23" font="1">Repeated Heading</text>
</page>
<page number="290" height="1000">
<text top="110" left="100" width="600" height="17" font="0">Third page of body words keeps the body font at fifteen points.</text>
<text top="700" left="100" width="200" height="23" font="1">Repeated Heading</text>
<text top="520" left="100" width="200" height="23" font="1">Third Page Title</text>
</page>
</pdf2xml>`;
  const { items } = outlineFromXml(xml, {
    offset: 23,
    sections: [{ label: "§5.1", from: 265, to: 267 }],
  });
  assert.deepEqual(items, [
    { page: 265, kind: "heading", title: "Efficiency", section: "§5.1" },
    { page: 265, kind: "heading", title: "buffer", section: "§5.1" },
    { page: 265, kind: "heading", title: "4.5.3 Lazy streams", section: "§5.1" },
    { page: 265, kind: "heading", title: "4.5.4 Buffers & Streams", section: "§5.1" },
    { page: 265, kind: "heading", title: "Split Heading", section: "§5.1" },
    { page: 265, kind: "heading", title: "Wrapped Title", section: "§5.1" },
    { page: 267, kind: "heading", title: "Third Page Title", section: "§5.1" },
  ]);
});

test("outlineFromXml：中文书抽大字号小节标题与定理、定义、引理", () => {
  const xml = `<pdf2xml>
<page number="10" height="1000">
\t<fontspec id="0" size="15" family="Songti"/>
\t<fontspec id="1" size="22" family="Heiti"/>
<text top="100" left="100" width="300" height="26" font="1">第二节 极限</text>
<text top="200" left="100" width="400" height="17" font="0"><b>定理 3.2</b> 拉格朗日中值定理</text>
<text top="250" left="100" width="400" height="17" font="0"><b>定义 1</b> 极限的定义</text>
<text top="300" left="100" width="400" height="17" font="0"><b>引理 2.1</b> 夹逼</text>
<text top="400" left="100" width="600" height="17" font="0">这是正文，用来确定正文字号是十五号，内容要足够长才稳。</text>
</page>
</pdf2xml>`;
  const { items } = outlineFromXml(xml, {
    offset: 0,
    sections: [{ label: "§1.2", from: 10, to: 20 }],
  });
  assert.deepEqual(items, [
    { page: 10, kind: "heading", title: "第二节 极限", section: "§1.2" },
    { page: 10, kind: "theorem", title: "定理 3.2 拉格朗日中值定理", section: "§1.2" },
    { page: 10, kind: "definition", title: "定义 1 极限的定义", section: "§1.2" },
    { page: 10, kind: "theorem", title: "引理 2.1 夹逼", section: "§1.2" },
  ]);
});

test("outlineFromXml：标签类别、编号、长度与纯数字过滤、节外页丢弃、同名只留第一次", () => {
  const longTitle = "很长的标题".repeat(20);
  const xml = `<pdf2xml>
<page number="20" height="1000">
\t<fontspec id="0" size="15" family="TimesLTStd"/>
\t<fontspec id="1" size="22" family="TimesLTStd"/>
<text top="100" height="17" font="0"><b>Algorithm 2</b> 二分查找</text>
<text top="140" height="24" font="1">Proposition One</text>
<text top="200" height="17" font="0"><b>Lemma 4.1</b> 引理</text>
<text top="240" height="17" font="0"><b>Corollary 4.2</b> 推论</text>
<text top="280" height="17" font="0"><b>Principle 4.3</b> 原理</text>
<text top="320" height="24" font="1">42</text>
<text top="380" height="24" font="1">A</text>
<text top="440" height="24" font="1">${longTitle}</text>
<text top="540" height="24" font="1">Proposition One</text>
<text top="620" height="17" font="0">${"Body text keeps the body font at fifteen points here for weighting. ".repeat(12)}</text>
</page>
<page number="30" height="1000">
<text top="100" height="24" font="1">Outside Section</text>
</page>
</pdf2xml>`;
  const { items } = outlineFromXml(xml, {
    offset: 0,
    sections: [{ label: "§2.1", from: 20, to: 25 }],
  });
  assert.deepEqual(items, [
    { page: 20, kind: "example", title: "Algorithm 2 二分查找", section: "§2.1" },
    { page: 20, kind: "heading", title: "Proposition One", section: "§2.1" },
    { page: 20, kind: "theorem", title: "Lemma 4.1 引理", section: "§2.1" },
    { page: 20, kind: "theorem", title: "Corollary 4.2 推论", section: "§2.1" },
    { page: 20, kind: "theorem", title: "Principle 4.3 原理", section: "§2.1" },
  ]);
});

const SCHEDULE = `<!-- xuegen:schedule:start rest=sun -->
| 天 | 日期 | 内容 | 材料 | 完成条件 |
|---|---|---|---|---|
| D1 | 2026-11-09（周一） | Ch5 §5.1：序列 | 书 §5.1 | 复述 |
| D2 | 2026-11-10（周二） | Ch5 §5.2：级数 | 书 §5.2 | 复述 |
| D9 | 2026-11-20（周五） | Ch5 §5.2：补课 | 书 §5.2 | 复述 |
<!-- xuegen:schedule:end -->`;

const TOC = `- Ch5 序列 · pp.264–272
  - §5.1 序列 · pp.264–266
  - §5.2 级数 · pp.267–269`;

function coursePage({ schedule = SCHEDULE, book = "epp-book", record = "" } = {}) {
  const link = book === null ? "" : `\n- [[shelf/${book}|Epp 书页]]`;
  return `<!-- xuegen:course-state -->
# 离散数学

## 计划表

${schedule}

## Learning Record

${record}## Relationships

- [[subjects/x|离散]]${link}
`;
}

function bookPage({ file = '"raw/books/epp.pdf"', offset = 23, toc = TOC, frontmatter = true } = {}) {
  const fm = frontmatter
    ? `---\nkind: book\ntitle: "Epp"\nfile: ${file}\npage_offset: ${offset}\n---\n\n`
    : "";
  const tocPart = toc === null ? "" : `## 目录\n\n${toc}\n`;
  return `${fm}# Epp\n\n${tocPart}`;
}

const LESSON_XML = `<pdf2xml>
<page number="287" height="1000">
\t<fontspec id="0" size="15" family="TimesLTStd"/>
\t<fontspec id="1" size="22" family="KievitOT"/>
<text top="100" height="24" font="1">Product Notation</text>
<text top="150" height="17" font="0"><b>Example 5.1.11</b> Computing Products</text>
<text top="200" height="17" font="0">A body line with enough characters to set fifteen as the body size.</text>
</page>
<page number="290" height="1000">
<text top="100" height="24" font="1">Series Heading</text>
<text top="150" height="17" font="0"><b>Theorem 5.2.1</b> Convergence Test</text>
<text top="200" height="17" font="0">Another body line with enough characters to keep the body size stable.</text>
</page>
</pdf2xml>`;

async function makeVault({ course = coursePage(), book = bookPage(), shelf = true } = {}) {
  const root = await mkdtemp(join(tmpdir(), "lesson-outline-"));
  const vault = join(root, "vault");
  await mkdir(join(vault, "wiki", "courses"), { recursive: true });
  await mkdir(join(vault, "wiki", "shelf"), { recursive: true });
  await writeFile(join(vault, "wiki", "courses", "epp.md"), course);
  if (shelf) await writeFile(join(vault, "wiki", "shelf", "epp-book.md"), book);
  return { root, vault };
}

test("lessonOutline：正常返回今天这节、书、清单与计数，传给 pdftohtml 的页码范围正确", async (t) => {
  const f = await makeVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const calls = [];
  const result = await lessonOutline(f.vault, "epp", "2026-11-09", {
    runPdftohtml: async (...args) => {
      calls.push(args);
      return LESSON_XML;
    },
  });
  assert.deepEqual(result, {
    lesson: { id: "D1", content: "Ch5 §5.1：序列" },
    book: "epp-book",
    items: [
      { page: 264, kind: "heading", title: "Product Notation", section: "§5.1" },
      { page: 264, kind: "example", title: "Example 5.1.11 Computing Products", section: "§5.1" },
    ],
    counts: { headings: 1, examples: 1, theorems: 0, definitions: 0, pages: 3 },
    reason: null,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], join(f.vault, "raw", "books", "epp.pdf"));
  assert.equal(calls[0][1], 287);
  assert.equal(calls[0][2], 289);
});

test("lessonOutline：各种没有清单的原因都返回 items 为空", async (t) => {
  const noLesson = await makeVault({ course: coursePage({ record: "- 完成：D1\n" }) });
  t.after(() => rm(noLesson.root, { recursive: true, force: true }));
  const r1 = await lessonOutline(noLesson.vault, "epp", "2026-11-09", {
    runPdftohtml: async () => LESSON_XML,
  });
  assert.equal(r1.reason, "今天没有要上的课");
  assert.deepEqual(r1.items, []);

  const noBook = await makeVault({ course: coursePage({ book: null }) });
  t.after(() => rm(noBook.root, { recursive: true, force: true }));
  const r2 = await lessonOutline(noBook.vault, "epp", "2026-11-09", {
    runPdftohtml: async () => LESSON_XML,
  });
  assert.equal(r2.reason, "这门课没链书");
  assert.deepEqual(r2.items, []);

  const missingFile = await makeVault({ book: bookPage({ file: '""' }) });
  t.after(() => rm(missingFile.root, { recursive: true, force: true }));
  const r3 = await lessonOutline(missingFile.vault, "epp", "2026-11-09", {
    runPdftohtml: async () => LESSON_XML,
  });
  assert.equal(r3.reason, "书页没有 PDF 文件");
  assert.deepEqual(r3.items, []);

  const notPdf = await makeVault({ book: bookPage({ file: '"raw/books/epp.epub"' }) });
  t.after(() => rm(notPdf.root, { recursive: true, force: true }));
  const r4 = await lessonOutline(notPdf.vault, "epp", "2026-11-09", {
    runPdftohtml: async () => LESSON_XML,
  });
  assert.equal(r4.reason, "书页没有 PDF 文件");
  assert.deepEqual(r4.items, []);

  const noSection = await makeVault({
    course: coursePage({
      schedule: SCHEDULE.replace("Ch5 §5.1：序列 | 书 §5.1", "第 1 课 | —"),
    }),
  });
  t.after(() => rm(noSection.root, { recursive: true, force: true }));
  const r5 = await lessonOutline(noSection.vault, "epp", "2026-11-09", {
    runPdftohtml: async () => LESSON_XML,
  });
  assert.equal(r5.reason, "目录里没有这节的页码");
  assert.deepEqual(r5.items, []);

  const noBinary = await makeVault();
  t.after(() => rm(noBinary.root, { recursive: true, force: true }));
  const r6 = await lessonOutline(noBinary.vault, "epp", "2026-11-09", {
    runPdftohtml: async () => {
      const error = new Error("spawn pdftohtml ENOENT");
      error.code = "ENOENT";
      throw error;
    },
  });
  assert.equal(r6.reason, "本机没有 pdftohtml");
  assert.deepEqual(r6.items, []);

  const noHeading = await makeVault();
  t.after(() => rm(noHeading.root, { recursive: true, force: true }));
  const emptyXml = `<pdf2xml>
<page number="287" height="1000">
\t<fontspec id="0" size="15" family="TimesLTStd"/>
<text top="200" height="17" font="0">Only body text appears on this page with no outline items.</text>
<text top="240" height="17" font="0">More body text appears so that nothing qualifies as a title.</text>
</page>
</pdf2xml>`;
  const r7 = await lessonOutline(noHeading.vault, "epp", "2026-11-09", {
    runPdftohtml: async () => emptyXml,
  });
  assert.equal(r7.reason, "原书里抽不出小标题");
  assert.deepEqual(r7.items, []);
});

test("lessonOutline：--lesson 取排期表里指定课次，不看日期", async (t) => {
  const f = await makeVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const calls = [];
  const result = await lessonOutline(f.vault, "epp", "2026-11-09", {
    lesson: "D9",
    runPdftohtml: async (...args) => {
      calls.push(args);
      return LESSON_XML;
    },
  });
  assert.deepEqual(result.lesson, { id: "D9", content: "Ch5 §5.2：补课" });
  assert.deepEqual(result.items, [
    { page: 267, kind: "heading", title: "Series Heading", section: "§5.2" },
    { page: 267, kind: "theorem", title: "Theorem 5.2.1 Convergence Test", section: "§5.2" },
  ]);
  assert.deepEqual(result.counts, { headings: 1, examples: 0, theorems: 1, definitions: 0, pages: 3 });
  assert.equal(calls[0][1], 290);
  assert.equal(calls[0][2], 292);
});

test("lessonOutline：material 与 content 的节取并集，按 label 去重并保持顺序", async (t) => {
  const schedule = SCHEDULE.replace(
    "| D1 | 2026-11-09（周一） | Ch5 §5.1：序列 | 书 §5.1 | 复述 |",
    "| D1 | 2026-11-09（周一） | Ch5 §5.1、§5.2：综合 | 书 §5.2 | 复述 |",
  );
  const f = await makeVault({ course: coursePage({ schedule }) });
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const result = await lessonOutline(f.vault, "epp", "2026-11-09", {
    runPdftohtml: async () => LESSON_XML,
  });
  assert.deepEqual(
    result.items.map((item) => [item.page, item.section, item.title]),
    [
      [264, "§5.1", "Product Notation"],
      [264, "§5.1", "Example 5.1.11 Computing Products"],
      [267, "§5.2", "Series Heading"],
      [267, "§5.2", "Theorem 5.2.1 Convergence Test"],
    ],
  );
  assert.equal(result.counts.pages, 6);
});

test("CLI：默认调用 pdftohtml，--json 与逐行文本两种输出", async (t) => {
  const f = await makeVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const bin = join(f.root, "bin");
  const xmlFile = join(f.root, "fixture.xml");
  await mkdir(bin);
  await writeFile(xmlFile, LESSON_XML);
  const fake = join(bin, "pdftohtml");
  await writeFile(fake, '#!/bin/sh\ncat "$LESSON_XML_FIXTURE"\n');
  await chmod(fake, 0o755);
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, LESSON_XML_FIXTURE: xmlFile };
  const jsonOut = await run(process.execPath, [SCRIPT, f.vault, "epp", "--today", "2026-11-09", "--json"], {
    env,
  });
  const parsed = JSON.parse(jsonOut.stdout);
  assert.equal(parsed.reason, null);
  assert.equal(parsed.items.length, 2);
  const textOut = await run(process.execPath, [SCRIPT, f.vault, "epp", "--today", "2026-11-09"], { env });
  assert.equal(
    textOut.stdout,
    "p.264 · heading · Product Notation\np.264 · example · Example 5.1.11 Computing Products\n",
  );
});
