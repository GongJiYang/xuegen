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

  it("collapses doubled backslashes in math", () => {
    expect(plainMath(String.raw`$m\\ge0$`)).toBe("m ≥ 0");
    expect(plainMath(String.raw`$1+\\left(\\frac12\\right)^m$`)).toBe("1+(1/2)^m");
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

  it("uses the same math segmentation as the renderer", () => {
    expect(plainMath("价格 $5 到 $8")).toBe("价格 $5 到 $8");
    expect(plainMath("价格 $5 和 $x^2$")).toBe("价格 5 和 $x²");
  });

  it("handles discrete math notation and common symbols", () => {
    expect(plainMath(String.raw`$\{a,b\}\subseteq A$`)).toBe("{a,b} ⊆ A");
    expect(plainMath(String.raw`$f:\mathbb{R}\to\mathbb{R}$`)).toBe("f:ℝ → ℝ");
    expect(plainMath(String.raw`$\lnot p\lor q$`)).toBe("¬p ∨ q");
    expect(plainMath(String.raw`$O(n\log n)$`)).toBe("O(n log n)");
    expect(plainMath(String.raw`$a \bmod n$`)).toBe("a mod n");
    expect(plainMath(String.raw`$\lfloor x \rfloor$`)).toBe("⌊x⌋");
    expect(plainMath(String.raw`$a\quad b\qquad c$`)).toBe("a b c");
    expect(plainMath(String.raw`$\mathbb{A}\mathcal{AB}\mathbf{x}\mathit{y}\operatorname{rank}$`)).toBe(
      "AABxyrank",
    );
    const symbols: [string, string][] = [
      ["subseteq", "⊆"],
      ["subset", "⊂"],
      ["supseteq", "⊇"],
      ["supset", "⊃"],
      ["cup", "∪"],
      ["cap", "∩"],
      ["setminus", "∖"],
      ["notin", "∉"],
      ["mid", "|"],
      ["lnot", "¬"],
      ["neg", "¬"],
      ["land", "∧"],
      ["wedge", "∧"],
      ["lor", "∨"],
      ["vee", "∨"],
      ["equiv", "≡"],
      ["sim", "∼"],
      ["Rightarrow", "⇒"],
      ["implies", "⇒"],
      ["iff", "⇔"],
      ["Leftrightarrow", "⇔"],
      ["leftrightarrow", "↔"],
      ["lfloor", "⌊"],
      ["rfloor", "⌋"],
      ["lceil", "⌈"],
      ["rceil", "⌉"],
      ["circ", "∘"],
      ["oplus", "⊕"],
      ["therefore", "∴"],
      ["varepsilon", "ε"],
      ["varphi", "φ"],
      ["eta", "η"],
      ["zeta", "ζ"],
      ["kappa", "κ"],
      ["xi", "ξ"],
      ["psi", "ψ"],
      ["chi", "χ"],
      ["nu", "ν"],
      ["Gamma", "Γ"],
      ["Theta", "Θ"],
      ["Lambda", "Λ"],
      ["Pi", "Π"],
      ["Phi", "Φ"],
      ["Psi", "Ψ"],
    ];
    for (const [command, symbol] of symbols) {
      expect(plainMath(`$\\${command}$`)).toBe(symbol);
    }
  });

  it("adds parentheses for roots and nested fractions when needed", () => {
    expect(plainMath(String.raw`$\sqrt{n+1}$`)).toBe("√(n+1)");
    expect(plainMath(String.raw`$\sqrt{d_k}$`)).toBe("√d_k");
    expect(plainMath(String.raw`$\frac{\frac{a}{b}}{c+1}$`)).toBe("(a/b)/(c+1)");
  });

  it("keeps text outside math and unpaired dollars unchanged", () => {
    expect(plainMath(String.raw`C:\users`)).toBe(String.raw`C:\users`);
    expect(plainMath("价格 $5")).toBe("价格 $5");
    expect(plainMath("")).toBe("");
    expect(plainMath("没有公式的标题")).toBe("没有公式的标题");
  });
});
