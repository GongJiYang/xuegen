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

test("outlineFromXml：同一 top 的不同字体片段先拼行再判标签，普通标题按主要片段字体", () => {
  const xml = `<pdf2xml>
<page number="283" height="1179">
\t<fontspec id="0" size="15" family="TimesLTStd"/>
\t<fontspec id="1" size="22" family="KievitOT"/>
\t<fontspec id="4" size="16" family="KievitOT"/>
\t<fontspec id="22" size="14" family="KievitOT-ExtraBold"/>
\t<fontspec id="23" size="14" family="KievitOT-ExtraBold"/>
<text top="147" left="266" width="171" height="19" font="4"><b>An Alternating Sequence</b></text>
<text top="149" left="156" width="56" height="17" font="22"><b>Example </b></text>
<text top="149" left="212" width="28" height="17" font="23"><b>5.1.2</b></text>
<text top="300" left="100" width="30" height="17" font="0">The </text>
<text top="300" left="130" width="180" height="23" font="1">Dominant Heading</text>
<text top="360" left="100" width="600" height="17" font="0">Body words fill this line so the body font stays at fifteen points.</text>
</page>
</pdf2xml>`;
  const { items } = outlineFromXml(xml, {
    offset: 0,
    sections: [{ label: "§5.1", from: 283, to: 284 }],
  });
  assert.deepEqual(items, [
    { page: 283, kind: "example", title: "Example 5.1.2 An Alternating Sequence", section: "§5.1" },
    { page: 283, kind: "heading", title: "The Dominant Heading", section: "§5.1" },
  ]);
});

test("outlineFromXml：标题行里数学字体的 =、==、\\= 拼行时保留", () => {
  const xml = `<pdf2xml>
<page number="130" height="1007">
\t<fontspec id="0" size="15" family="CMR10"/>
\t<fontspec id="1" size="15" family="CMBXTI10"/>
\t<fontspec id="2" size="13" family="Courier"/>
<text top="529" left="188" width="52" height="15" font="1"><i><b>2.8.2.1</b></i></text>
<text top="529" left="257" width="120" height="15" font="1"><i><b>Unification (the</b></i></text>
<text top="531" left="382" width="8" height="11" font="2">=</text>
<text top="529" left="397" width="77" height="15" font="1"><i><b>operation)</b></i></text>
<text top="600" left="188" width="52" height="15" font="1"><i><b>3.1.1</b></i></text>
<text top="600" left="250" width="120" height="15" font="1"><i><b>Equality (the</b></i></text>
<text top="602" left="380" width="16" height="11" font="2">==</text>
<text top="600" left="404" width="77" height="15" font="1"><i><b>operation)</b></i></text>
<text top="670" left="188" width="52" height="15" font="1"><i><b>3.1.2</b></i></text>
<text top="670" left="250" width="120" height="15" font="1"><i><b>Disequality (the</b></i></text>
<text top="672" left="380" width="16" height="11" font="2">\\=</text>
<text top="670" left="404" width="77" height="15" font="1"><i><b>operation)</b></i></text>
<text top="750" left="188" width="600" height="13" font="0">Body words keep the body font at fifteen points here for weighting.</text>
</page>
</pdf2xml>`;
  const { items } = outlineFromXml(xml, {
    offset: 31,
    sections: [{ label: "§2.8.2.1", from: 99, to: 99 }],
  });
  assert.deepEqual(
    items.map((item) => item.title),
    [
      "2.8.2.1 Unification (the = operation)",
      "3.1.1 Equality (the == operation)",
      "3.1.2 Disequality (the \\= operation)",
    ],
  );
});

test("outlineFromXml：习题段标题收为 exercises，之后到下一个非习题标题前不收例题定理", () => {
  const xml = `<pdf2xml>
<page number="296" height="1179">
\t<fontspec id="0" size="15" family="TimesLTStd"/>
\t<fontspec id="1" size="22" family="KievitOT"/>
\t<fontspec id="2" size="24" family="KievitOT-ExtraBold"/>
<text top="100" left="200" width="200" height="23" font="1">Product Notation</text>
<text top="160" left="200" width="200" height="17" font="0"><b>Example 5.1.1</b> Computing Products</text>
<text top="220" left="200" width="200" height="18" font="0"><b>Theorem 5.1.1</b></text>
<text top="300" left="158" width="177" height="27" font="2"><b>ExERCISE SET 5.1*</b></text>
<text top="360" left="158" width="89" height="16" font="0"><b>theorem 5.2.2.</b></text>
<text top="400" left="158" width="200" height="17" font="0"><b>Example 5.1.9</b> Reference</text>
<text top="440" left="158" width="200" height="17" font="0"><b>Definition 2.1</b> Bad</text>
<text top="520" left="158" width="273" height="23" font="2"><b>ANSWERS FOR TEST YOURSELF</b></text>
<text top="580" left="185" width="400" height="16" font="0">proposition 5.3.1 as a model) to show that any 5 stamps or 8 stamps.</text>
<text top="680" left="200" width="600" height="17" font="0">Body words fill this line so the body font stays at fifteen points.</text>
</page>
<page number="297" height="1179">
<text top="100" left="200" width="300" height="23" font="1">Mathematical Induction I: Proving Formulas</text>
<text top="160" left="200" width="300" height="18" font="0"><b>Theorem 5.2.1</b> Sum of the First n Integers</text>
<text top="220" left="200" width="200" height="18" font="0"><b>proposition 5.3.1</b></text>
<text top="300" left="200" width="600" height="17" font="0">Another body line keeps the body font at fifteen points across pages.</text>
</page>
</pdf2xml>`;
  const { items } = outlineFromXml(xml, {
    offset: 0,
    sections: [{ label: "§5.1", from: 296, to: 297 }],
  });
  assert.deepEqual(items, [
    { page: 296, kind: "heading", title: "Product Notation", section: "§5.1" },
    { page: 296, kind: "example", title: "Example 5.1.1 Computing Products", section: "§5.1" },
    { page: 296, kind: "theorem", title: "Theorem 5.1.1", section: "§5.1" },
    { page: 296, kind: "exercises", title: "ExERCISE SET 5.1*", section: "§5.1" },
    { page: 296, kind: "exercises", title: "ANSWERS FOR TEST YOURSELF", section: "§5.1" },
    { page: 297, kind: "heading", title: "Mathematical Induction I: Proving Formulas", section: "§5.1" },
    { page: 297, kind: "theorem", title: "Theorem 5.2.1 Sum of the First n Integers", section: "§5.1" },
    { page: 297, kind: "theorem", title: "proposition 5.3.1", section: "§5.1" },
  ]);
});

test("outlineFromXml：标签行不像标题的不收（词数、正文续写、括号）", () => {
  const xml = `<pdf2xml>
<page number="320" height="1179">
\t<fontspec id="0" size="15" family="TimesLTStd"/>
\t<fontspec id="1" size="22" family="KievitOT"/>
<text top="100" left="200" width="200" height="23" font="1">Sequences</text>
<text top="160" left="200" width="400" height="17" font="0">Example 5.1.4 one two three four five six seven eight nine ten eleven twelve thirteen</text>
<text top="200" left="200" width="400" height="17" font="0">proposition 5.3.1 as a model) to show that any 5 stamps or 8 stamps.</text>
<text top="240" left="200" width="400" height="17" font="0">proposition 5.3.1 for any integer n</text>
<text top="280" left="200" width="300" height="17" font="0"><b>Example 5.1.3</b> Finding an Explicit Formula to Fit Given Initial Terms</text>
<text top="360" left="200" width="600" height="17" font="0">Body words fill this line so the body font stays at fifteen points.</text>
</page>
</pdf2xml>`;
  const { items } = outlineFromXml(xml, {
    offset: 0,
    sections: [{ label: "§5.3", from: 320, to: 321 }],
  });
  assert.deepEqual(items, [
    { page: 320, kind: "heading", title: "Sequences", section: "§5.3" },
    {
      page: 320,
      kind: "example",
      title: "Example 5.1.3 Finding an Explicit Formula to Fit Given Initial Terms",
      section: "§5.3",
    },
  ]);
});

test("outlineFromXml：图里的字不收（两个以上独立符号词、去重后只剩一个词）", () => {
  const xml = `<pdf2xml>
<page number="315" height="1007">
\t<fontspec id="0" size="15" family="CMR10"/>
\t<fontspec id="1" size="18" family="Times"/>
\t<fontspec id="2" size="15" family="CMBX10"/>
<text top="170" left="414" width="67" height="16" font="1">Unbound</text>
<text top="170" left="573" width="85" height="16" font="1">Determined</text>
<text top="188" left="255" width="67" height="16" font="1">Unbound</text>
<text top="188" left="442" width="10" height="16" font="1">+</text>
<text top="188" left="610" width="10" height="16" font="1">+</text>
<text top="209" left="422" width="51" height="16" font="1">needed</text>
<text top="209" left="590" width="51" height="16" font="1">needed</text>
<text top="300" left="200" width="400" height="15" font="2"><b>4.5.2 Declarative computation models</b></text>
<text top="360" left="200" width="600" height="15" font="0">Body words fill this line so the body font stays at fifteen points.</text>
</page>
</pdf2xml>`;
  const { items } = outlineFromXml(xml, {
    offset: 31,
    sections: [{ label: "§4.5", from: 284, to: 284 }],
  });
  assert.deepEqual(items, [
    { page: 284, kind: "heading", title: "4.5.2 Declarative computation models", section: "§4.5" },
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
  const noLesson = await makeVault({ course: coursePage({ record: "- 完成：D1、D2、D9\n" }) });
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
