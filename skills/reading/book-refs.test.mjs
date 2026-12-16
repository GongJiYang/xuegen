#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { forwardProblems, refsInText, resolveRef, sectionRefs } from "./book-refs.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "book-refs.mjs");

function hasTool(name) {
  try {
    execFileSync("sh", ["-c", `command -v ${name}`], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

test("refsInText：英文 Section 与 Sections 列表", () => {
  assert.deepEqual(refsInText("as explained in Section 2.8.2.1, the"), ["2.8.2.1"]);
  assert.deepEqual(refsInText("Sections 2.3 and 2.4"), ["2.3", "2.4"]);
  assert.deepEqual(refsInText("Sections 2.3, 2.4, 2.5"), ["2.3", "2.4", "2.5"]);
  assert.deepEqual(refsInText("Sections 2.3–2.4"), ["2.3", "2.4"]);
});

test("refsInText：§、中文章节写法与去重", () => {
  assert.deepEqual(refsInText("§ 4.2"), ["4.2"]);
  assert.deepEqual(refsInText("§2.8 与 §2.8.1"), ["2.8", "2.8.1"]);
  assert.deepEqual(refsInText("见第 3.4 节"), ["3.4"]);
  assert.deepEqual(refsInText("2.8 节的结论"), ["2.8"]);
  assert.deepEqual(refsInText("见 2.8"), ["2.8"]);
  assert.deepEqual(refsInText("§2.8、Section 2.8"), ["2.8"]);
});

test("refsInText：图、表、习题里的编号不算引用", () => {
  assert.deepEqual(refsInText("see Figure 2.8 and Table 3.1"), []);
  assert.deepEqual(refsInText("Exercise 1.2"), []);
  assert.deepEqual(refsInText("Example 1.2"), []);
  assert.deepEqual(refsInText("Eq. 1.2"), []);
  assert.deepEqual(refsInText("(2.8)"), []);
  assert.deepEqual(refsInText("图 2.8、表 3.1、例 4.2、习题 5.3"), []);
});

test("resolveRef：最长点分前缀，2.80 不算 2.8", () => {
  assert.equal(resolveRef("2.8.2.1", ["§2.8", "§2.10", "§4.4"]), "§2.8");
  assert.equal(resolveRef("2.10.1", ["§2.8", "§2.10", "§4.4"]), "§2.10");
  assert.equal(resolveRef("9.9", ["§2.8", "§2.10", "§4.4"]), null);
  assert.equal(resolveRef("2.80", ["§2.8"]), null);
  assert.equal(resolveRef("2.8", ["§2.8"]), "§2.8");
});

test("sectionRefs：按书内页码读每一节的文字，同一个 to 只留第一次", () => {
  const pages = ["Cover", "See §4.4 for details.", "§4.4 also uses Section 2.8.2.1; see §2.8 again."];
  const toc = [
    {
      label: "Ch2",
      title: "Model",
      from: 1,
      to: 1,
      sections: [{ label: "§2.8", title: "Advanced", from: 1, to: 1 }],
    },
    {
      label: "Ch4",
      title: "Concurrency",
      from: 2,
      to: 2,
      sections: [{ label: "§4.4", title: "Direct use", from: 2, to: 2 }],
    },
  ];
  assert.deepEqual(sectionRefs(pages, toc, 1), [
    { section: "§2.8", refs: [{ to: "§4.4", raw: "4.4", page: 1 }] },
    { section: "§4.4", refs: [{ to: "§2.8", raw: "2.8.2.1", page: 2 }] },
  ]);
});

test("forwardProblems：书里在前、课程排在后报 later，书里在前没排报 missing，同课不报", () => {
  const refs = [{ section: "§4.4", refs: [{ to: "§2.8", raw: "2.8.2.1", page: 277 }] }];
  const labels = ["§2.8", "§4.4"];
  const order = ["§2.8", "§4.4"];
  const later = forwardProblems(
    [
      { id: "D1", date: "2026-12-01", sections: ["§4.4"] },
      { id: "D2", date: "2026-12-08", sections: ["§2.8"] },
    ],
    refs,
    labels,
    order,
  );
  assert.deepEqual(later, [
    {
      kind: "later",
      lesson: "D1",
      section: "§4.4",
      to: "§2.8",
      page: 277,
      laterLesson: "D2",
      laterDate: "2026-12-08",
    },
  ]);
  const missing = forwardProblems(
    [{ id: "D1", date: "2026-12-01", sections: ["§4.4"] }],
    refs,
    labels,
    order,
  );
  assert.deepEqual(missing, [
    { kind: "missing", lesson: "D1", section: "§4.4", to: "§2.8", page: 277 },
  ]);
  assert.deepEqual(
    forwardProblems(
      [{ id: "D1", date: "2026-12-01", sections: ["§4.4", "§2.8"] }],
      refs,
      labels,
      order,
    ),
    [],
  );
  assert.deepEqual(
    forwardProblems(
      [
        { id: "D0", date: "2026-11-24", sections: ["§2.8"] },
        { id: "D1", date: "2026-12-01", sections: ["§4.4"] },
      ],
      refs,
      labels,
      order,
    ),
    [],
  );
});

test("forwardProblems：书里往后指的引用不报", () => {
  const refs = [{ section: "§1.8", refs: [{ to: "§4.5", raw: "4.5", page: 40 }] }];
  const labels = ["§1.8", "§4.5"];
  const order = ["§1.8", "§4.5"];
  assert.deepEqual(
    forwardProblems(
      [
        { id: "D1", date: "2026-12-01", sections: ["§1.8"] },
        { id: "D2", date: "2026-12-08", sections: ["§4.5"] },
      ],
      refs,
      labels,
      order,
    ),
    [],
  );
  assert.deepEqual(
    forwardProblems(
      [{ id: "D1", date: "2026-12-01", sections: ["§1.8"] }],
      refs,
      labels,
      order,
    ),
    [],
  );
});

test("forwardProblems：节不在目录顺序里就不判断", () => {
  const refs = [
    { section: "§2.8", refs: [{ to: "§4.4", raw: "4.4", page: 10 }] },
    { section: "§4.4", refs: [{ to: "§2.8", raw: "2.8", page: 20 }] },
  ];
  const labels = ["§2.8", "§4.4"];
  assert.deepEqual(
    forwardProblems(
      [{ id: "D1", date: "2026-12-01", sections: ["§2.8"] }],
      refs,
      labels,
      ["§2.8"],
    ),
    [],
  );
  assert.deepEqual(
    forwardProblems(
      [
        { id: "D1", date: "2026-12-01", sections: ["§4.4"] },
        { id: "D2", date: "2026-12-08", sections: ["§2.8"] },
      ],
      refs,
      labels,
      ["§4.4"],
    ),
    [],
  );
});

const pdftotextReady = hasTool("pdftotext");
const cupsfilterReady = hasTool("cupsfilter");

test(
  "refs 命令：小 PDF 读出引用",
  {
    skip: !pdftotextReady
      ? "本机没装 pdftotext"
      : !cupsfilterReady
        ? "仓库里不放 PDF，本机也没有 cupsfilter 可临时造一份"
        : false,
  },
  async () => {
    const vault = await mkdtemp(join(tmpdir(), "book-refs-"));
    try {
      await mkdir(join(vault, "wiki", "shelf"), { recursive: true });
      await mkdir(join(vault, "raw", "books"), { recursive: true });
      const source = join(vault, "source.txt");
      await writeFile(source, "See Section 2.8.2.1 for details.\n\f§2.8 explains the detail.\n");
      const pdf = execFileSync("cupsfilter", [source], {
        maxBuffer: 8 * 1024 * 1024,
        stdio: ["ignore", "pipe", "ignore"],
      });
      await writeFile(join(vault, "raw", "books", "refbook.pdf"), pdf);
      const page = [
        "---",
        "kind: book",
        "file: raw/books/refbook.pdf",
        "page_offset: 0",
        "---",
        "",
        "# Ref Book",
        "",
        "## 目录",
        "- Ch2 Model · pp.1–1",
        "  - §2.8 Advanced · pp.1–1",
        "- Ch4 Concurrency · pp.2–2",
        "  - §4.4 Direct use · pp.2–2",
        "",
      ].join("\n");
      await writeFile(join(vault, "wiki", "shelf", "refbook.md"), page);
      const stdout = execFileSync(process.execPath, [SCRIPT, "refs", vault, "refbook", "--json"], {
        encoding: "utf8",
      });
      assert.deepEqual(JSON.parse(stdout), [
        { section: "§2.8", refs: [] },
        { section: "§4.4", refs: [{ to: "§2.8", raw: "2.8", page: 2 }] },
      ]);
    } finally {
      await rm(vault, { recursive: true, force: true });
    }
  },
);

test("refs 命令：书页没有 file 时退出码 2", async () => {
  const vault = await mkdtemp(join(tmpdir(), "book-refs-missing-"));
  try {
    await mkdir(join(vault, "wiki", "shelf"), { recursive: true });
    await writeFile(
      join(vault, "wiki", "shelf", "nofile.md"),
      "---\nkind: book\n---\n\n## 目录\n- Ch1 Start · pp.1–1\n  - §1.1 Tone · pp.1–1\n",
    );
    let code = 0;
    try {
      execFileSync(process.execPath, [SCRIPT, "refs", vault, "nofile"], { stdio: "pipe" });
    } catch (error) {
      code = error.status;
    }
    assert.equal(code, 2);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});
