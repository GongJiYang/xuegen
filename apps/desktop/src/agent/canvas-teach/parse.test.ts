import { describe, expect, it } from "vitest";
import { parseFirstTeach, parseNextTeach, parseTeachJson, repairLatexJson } from "./parse.js";

function card(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    n: 1,
    total: 2,
    title: "定义",
    covers: ["定义"],
    paragraphs: ["先看定义。"],
    check: "想一想？",
    terms: ["定义"],
    pages: { from: 1, to: 2 },
    ...overrides,
  };
}

describe("repairLatexJson", () => {
  const cases: [string, string][] = [
    [String.raw`{"x":"$\frac{1}{2}$"}`, String.raw`$\frac{1}{2}$`],
    [String.raw`{"x":"$a \to b$"}`, String.raw`$a \to b$`],
    [String.raw`{"x":"$a \neq b$"}`, String.raw`$a \neq b$`],
    [String.raw`{"x":"$\beta$"}`, String.raw`$\beta$`],
    [String.raw`{"x":"$a \rightarrow b$"}`, String.raw`$a \rightarrow b$`],
    [String.raw`{"x":"$\alpha + \gamma$"}`, String.raw`$\alpha + \gamma$`],
    [String.raw`{"x":"$\sum_{i=1}^n i$"}`, String.raw`$\sum_{i=1}^n i$`],
    [String.raw`{"x":"$\int_0^1 f(x)\,dx$"}`, String.raw`$\int_0^1 f(x)\,dx$`],
    [String.raw`{"x":"$\sqrt{x}$"}`, String.raw`$\sqrt{x}$`],
    [String.raw`{"x":"$\underline{x}$"}`, String.raw`$\underline{x}$`],
    [String.raw`{"x":"$a \times b \cdot c$"}`, String.raw`$a \times b \cdot c$`],
    [String.raw`{"x":"$\left( x \right)$"}`, String.raw`$\left( x \right)$`],
    [String.raw`{"x":"$\frac{a}{b}$ and $c \le d$"}`, String.raw`$\frac{a}{b}$ and $c \le d$`],
  ];

  it("repairs unescaped LaTeX backslashes in JSON strings", () => {
    for (const [raw, expected] of cases) {
      const parsed = JSON.parse(repairLatexJson(raw)) as { x: string };
      expect(parsed.x, raw).toBe(expected);
    }
  });

  it("keeps valid JSON escapes and already escaped backslashes", () => {
    const raw = String.raw`{"a":"line\n next","b":"tab\t here","c":"\u4e2d","d":"\\frac{1}{2}","e":"quote \" ok"}`;
    expect(JSON.parse(repairLatexJson(raw))).toEqual({
      a: "line\n next",
      b: "tab\t here",
      c: "中",
      d: String.raw`\frac{1}{2}`,
      e: 'quote " ok',
    });
  });

  it("only keeps backslash-letter sequences that are known LaTeX commands", () => {
    const cases: [string, string][] = [
      [String.raw`{"x":"\nfun {Generate N}"}`, "\nfun {Generate N}"],
      [String.raw`{"x":"\nend"}`, "\nend"],
      [String.raw`{"x":"\nthen"}`, "\nthen"],
      [String.raw`{"x":"\neq"}`, String.raw`\neq`],
      [String.raw`{"x":"\nabla f"}`, String.raw`\nabla f`],
      [String.raw`{"x":"\to"}`, String.raw`\to`],
      [String.raw`{"x":"\theta"}`, String.raw`\theta`],
      [String.raw`{"x":"\nu=1"}`, String.raw`\nu=1`],
      [String.raw`{"x":"\total"}`, "\total"],
      [String.raw`{"x":"\nnot x"}`, "\nnot x"],
      [String.raw`{"x":"\textbf{a} \textit{b}"}`, String.raw`\textbf{a} \textit{b}`],
    ];
    for (const [raw, expected] of cases) {
      const parsed = JSON.parse(repairLatexJson(raw)) as { x: string };
      expect(parsed.x, raw).toBe(expected);
    }
  });

  it("treats escapes inside backticks and fenced code blocks as normal newlines", () => {
    const inline = '{"x":"`\\nfun`"}';
    expect((JSON.parse(repairLatexJson(inline)) as { x: string }).x).toBe("`\nfun`");
    const fence = '{"x":"```\\nfun {Generate N}\\n```"}';
    expect((JSON.parse(repairLatexJson(fence)) as { x: string }).x).toBe("```\nfun {Generate N}\n```");
    const commandInCode = '{"x":"`\\neq`"}';
    expect((JSON.parse(repairLatexJson(commandInCode)) as { x: string }).x).toBe("`\neq`");
  });
});

describe("parseTeachJson", () => {
  it("extracts JSON from a fence and repairs LaTeX", () => {
    const parsed = parseTeachJson("```json\n" + String.raw`{"x":"$\frac{1}{2}$"}` + "\n```");
    expect(parsed).toEqual({ ok: true, value: { x: String.raw`$\frac{1}{2}$` } });
  });

  it("reports missing or broken JSON", () => {
    expect(parseTeachJson("not json")).toMatchObject({ ok: false, reason: expect.stringContaining("没有读出") });
    expect(parseTeachJson("{")).toMatchObject({ ok: false, reason: expect.stringContaining("JSON") });
  });
});

describe("parseFirstTeach", () => {
  it("validates plan and first card", () => {
    const raw = JSON.stringify({
      plan: [
        { title: "定义", from: 1, to: 2 },
        { title: "例子", from: 3, to: 4 },
      ],
      card: card(),
      summary: "讲清定义。",
    });
    const parsed = parseFirstTeach(raw, true);
    expect(parsed).toEqual({
      ok: true,
      plan: [
        { title: "定义", from: 1, to: 2 },
        { title: "例子", from: 3, to: 4 },
      ],
      card: {
        n: 1,
        total: 2,
        title: "定义",
        covers: ["定义"],
        paragraphs: ["先看定义。"],
        check: "想一想？",
        terms: ["定义"],
        pages: { from: 1, to: 2 },
      },
      summary: "讲清定义。",
    });
  });

  it("removes check when think is off", () => {
    const raw = JSON.stringify({
      plan: [{ title: "定义" }],
      card: card({ total: 1 }),
      summary: "讲清定义。",
    });
    const parsed = parseFirstTeach(raw, false);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect("check" in parsed.card).toBe(false);
  });

  it("rejects empty plans, bad cards and missing summary", () => {
    expect(parseFirstTeach(JSON.stringify({ plan: [], card: card(), summary: "s" }), true)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("计划"),
    });
    expect(
      parseFirstTeach(JSON.stringify({ plan: [{ title: "定义" }], card: card({ paragraphs: [] }), summary: "s" }), true),
    ).toMatchObject({ ok: false, reason: expect.stringContaining("卡") });
    expect(
      parseFirstTeach(JSON.stringify({ plan: [{ title: "定义" }], card: card({ n: 2, total: 1 }), summary: "s" }), true),
    ).toMatchObject({ ok: false, reason: expect.stringContaining("编号") });
    expect(
      parseFirstTeach(JSON.stringify({ plan: [{ title: "定义" }], card: card({ total: 1 }), summary: "" }), true),
    ).toMatchObject({ ok: false, reason: expect.stringContaining("summary") });
  });

  it("allows up to 20 planned cards and rejects 21, plus bad page ranges", () => {
    const twenty = Array.from({ length: 20 }, (_, index) => ({ title: `卡${index + 1}` }));
    expect(parseFirstTeach(JSON.stringify({ plan: twenty, card: card(), summary: "s" }), true).ok).toBe(true);
    const many = Array.from({ length: 21 }, (_, index) => ({ title: `卡${index + 1}` }));
    expect(parseFirstTeach(JSON.stringify({ plan: many, card: card(), summary: "s" }), true).ok).toBe(false);
    expect(
      parseFirstTeach(
        JSON.stringify({ plan: [{ title: "定义", from: 5, to: 2 }], card: card({ total: 1 }), summary: "s" }),
        true,
      ).ok,
    ).toBe(false);
  });
});

describe("parseNextTeach", () => {
  it("fixes texttt code and trims an answer after check's question", () => {
    const raw = JSON.stringify({
      card: card({
        n: 2,
        total: 2,
        paragraphs: [String.raw`$\texttt{fun lazy \{F1 X\} end}$`],
        check: "这里为什么成立？因为每个节点都有父节点，所以一定能回溯到根。",
      }),
      summary: "下一张。",
    });
    const parsed = parseNextTeach(raw, 2, 2, true);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.card.paragraphs).toEqual(["`fun lazy {F1 X} end`"]);
      expect(parsed.card.check).toBe("这里为什么成立？");
    }
  });

  it("replaces leftover literal backslash-n in paragraphs unless it is a known command", () => {
    const raw = JSON.stringify({
      card: card({
        n: 2,
        total: 2,
        paragraphs: [String.raw`\nfun {Generate N}`, String.raw`\neq`, String.raw`\nend`],
      }),
      summary: "下一张。",
    });
    const parsed = parseNextTeach(raw, 2, 2, true);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.card.paragraphs).toEqual(["\nfun {Generate N}", String.raw`\neq`, "\nend"]);
    }
  });

  it("normalizes bracket math in paragraphs and strips math from the title", () => {
    const raw = JSON.stringify({
      card: card({
        n: 2,
        total: 2,
        title: String.raw`为什么用 $\sqrt{d_k}$ 缩放`,
        paragraphs: [
          String.raw`先算注意力：\[ \text{softmax}\left(\frac{QK^T}{\sqrt{d_k}}\right)V \] 再看下一层。`,
          String.raw`其中 \(d_k\) 是维度。`,
        ],
      }),
      summary: "下一张。",
    });
    const parsed = parseNextTeach(raw, 2, 2, true);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.card.title).toBe("为什么用 √d_k 缩放");
      expect(parsed.card.paragraphs).toEqual([
        "先算注意力：",
        String.raw`$$\text{softmax}\left(\frac{QK^T}{\sqrt{d_k}}\right)V$$`,
        "再看下一层。",
        "其中 $d_k$ 是维度。",
      ]);
    }
  });

  it("validates the next card number and total", () => {
    const raw = JSON.stringify({ card: card({ n: 2, total: 2 }), summary: "下一张。" });
    const parsed = parseNextTeach(raw, 2, 2, true);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.card).toMatchObject({ n: 2, total: 2, title: "定义" });
    expect(parseNextTeach(raw, 1, 2, true)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("编号"),
    });
  });
});
