import { describe, expect, it } from "vitest";
import { decodeEscapes, plainMath } from "./math-text.js";

describe("decodeEscapes", () => {
  it("turns a unicode escape into its character and leaves other text alone", () => {
    expect(decodeEscapes(String.raw`$1+2+\u22ef+n$`)).toBe("$1+2+⋯+n$");
    expect(decodeEscapes(String.raw`C:\users`)).toBe(String.raw`C:\users`);
  });
});

describe("plainMath", () => {
  it("turns math into plain readable text", () => {
    expect(plainMath(String.raw`求和公式：$1+2+\u22ef+n$ 的完整归纳证明`)).toBe(
      "求和公式：1+2+⋯+n 的完整归纳证明",
    );
    expect(plainMath("从 $n$ 个里选 $r$ 个")).toBe("从 n 个里选 r 个");
    expect(
      plainMath(String.raw`对每个整数 $n\ge 1$，$\displaystyle\sum_{k=1}^{n} k = \frac{n(n+1)}{2}$。`),
    ).toBe("对每个整数 n ≥ 1，∑(k=1…n) k = n(n+1)/2。");
  });

  it("turns fractions and powers into linear text", () => {
    expect(plainMath(String.raw`$\frac{a+b}{2}$`)).toBe("(a+b)/2");
    expect(plainMath(String.raw`$\frac{1}{n(n+1)}$`)).toBe("1/(n(n+1))");
    expect(plainMath("$x^2$")).toBe("x²");
    expect(plainMath("$2^n$")).toBe("2ⁿ");
    expect(plainMath("$x^{2n}$")).toBe("x^(2n)");
  });

  it("turns display math and known commands into symbols", () => {
    expect(plainMath(String.raw`$$x^2$$`)).toBe("x²");
    expect(
      plainMath(
        String.raw`$\prod_{i=1}^{n} a_i \cdots b \ldots c \dots d \ge e \leq f \ne g \times h \cdot i \in j \to k$`,
      ),
    ).toBe("∏(i=1…n) a_i ⋯ b … c … d ≥ e ≤ f ≠ g × h · i ∈ j → k");
    expect(
      plainMath(String.raw`$\forall x \exists y \emptyset \infty \pm 1$`),
    ).toBe("∀ x ∃ y ∅ ∞ ± 1");
  });

  it("keeps text outside math and unpaired dollars unchanged", () => {
    expect(plainMath(String.raw`C:\users`)).toBe(String.raw`C:\users`);
    expect(plainMath("价格 $5")).toBe("价格 $5");
    expect(plainMath("")).toBe("");
    expect(plainMath("没有公式的标题")).toBe("没有公式的标题");
  });
});
