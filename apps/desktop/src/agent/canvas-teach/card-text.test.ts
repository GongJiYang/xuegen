import { describe, expect, it } from "vitest";
import { cardLengthProblem, cardVisibleLength, fixTextttCode, trimCheckAnswer } from "./card-text.js";

describe("fixTextttCode", () => {
  it("turns math-wrapped texttt into inline code and removes escapes", () => {
    expect(
      fixTextttCode(String.raw`$\texttt{fun lazy \{F1 X\} 1+X*(3+X*(3+X)) end}$`),
    ).toBe("`fun lazy {F1 X} 1+X*(3+X*(3+X)) end`");
    expect(
      fixTextttCode(String.raw`$\texttt{\{ByNeed proc \{\$ A\} A=111*111 end Y\}}$`),
    ).toBe("`{ByNeed proc {$ A} A=111*111 end Y}`");
  });

  it("keeps a half-broken texttt inside math unchanged", () => {
    const broken = String.raw`$\texttt{\{ }x\ y\texttt{\}}$`;
    expect(fixTextttCode(broken)).toBe(broken);
  });

  it("converts display math and stray texttt in paragraphs", () => {
    expect(fixTextttCode(String.raw`$$\texttt{a\_b}$$`)).toBe("`a_b`");
    expect(fixTextttCode(String.raw`先看 \texttt{x\_y} 再看 \texttt{\{z\}}`)).toBe(
      "先看 `x_y` 再看 `{z}`",
    );
    expect(fixTextttCode("公式 $x+1$ 不动")).toBe("公式 $x+1$ 不动");
  });
});

describe("trimCheckAnswer", () => {
  it("cuts an answer after the last question mark when it is longer than six characters", () => {
    expect(trimCheckAnswer("为什么？因为定义里要求每个节点都有父节点。")).toBe("为什么？");
    expect(trimCheckAnswer("第一问？第二问？答案是它不成立。")).toBe("第一问？第二问？");
  });

  it("keeps short tails and plain questions", () => {
    expect(trimCheckAnswer("为什么？短答")).toBe("为什么？短答");
    expect(trimCheckAnswer("想一想，这里成立吗？")).toBe("想一想，这里成立吗？");
  });
});

describe("cardLengthProblem", () => {
  it("flags a card whose paragraphs total over 560 characters, ignoring a single long paragraph", () => {
    expect(cardLengthProblem(["字".repeat(560)])).toBeNull();
    expect(cardLengthProblem(["字".repeat(561)])).toContain("现在 561 字");
    expect(cardLengthProblem(["字".repeat(300)])).toBeNull();
    expect(cardLengthProblem(["字".repeat(300), "字".repeat(261)])).toContain("现在 561 字");
  });

  it("does not count fenced code blocks", () => {
    const code = "```\n" + "x".repeat(900) + "\n```";
    expect(cardLengthProblem([code, "字".repeat(560)])).toBeNull();
    expect(cardLengthProblem([code, "字".repeat(561)])).toContain("现在 561 字");
    expect(cardVisibleLength([code, "短正文"])).toBe(3);
  });

  it("uses the required retry wording", () => {
    expect(cardLengthProblem(["字".repeat(561)])).toBe(
      "现在 561 字，压到 450 字以内；一张卡只讲一件事",
    );
  });
});
