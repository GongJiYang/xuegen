import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InlineMarkdown, InlineText } from "./inline-text.js";

afterEach(cleanup);

function renderText(text: string) {
  return render(<InlineText text={text} />);
}

describe("InlineText", () => {
  it("turns title math into KaTeX and decodes unicode escapes", () => {
    const { container } = renderText(String.raw`求和公式：$1+2+\u22ef+n$ 的完整归纳证明`);
    expect(container.querySelector(".katex")).not.toBeNull();
    const text = container.textContent ?? "";
    expect(text).not.toContain("$");
    expect(text).not.toContain("\\u");
    expect(text).toContain("求和公式：");
    expect(text).toContain("的完整归纳证明");
  });

  it("keeps Markdown-looking characters in plain text", () => {
    for (const title of ["1. 用 * 号", "# 开头"]) {
      const { container, unmount } = renderText(title);
      expect(container.textContent).toBe(title);
      expect(container.querySelector("strong, h1, ol, li")).toBeNull();
      unmount();
    }
  });

  it("renders nothing for an empty title", () => {
    const { container } = renderText("");
    expect(container.textContent).toBe("");
    expect(container.firstChild).toBeNull();
  });

  it("typesets display math inline and drops displaystyle", () => {
    const { container } = renderText(String.raw`$$x^2$$ 和 $\displaystyle\sum_{k=1}^{n} k$`);
    expect(container.querySelector(".katex")).not.toBeNull();
    expect(container.querySelector(".katex-display")).toBeNull();
    expect(container.querySelector(".katex-mathml annotation")?.textContent).not.toContain(
      "\\displaystyle",
    );
  });

  it("glues punctuation after a formula with bear-glue", () => {
    const { container } = renderText("求 $x^2$。");
    const glue = container.querySelector(".bear-glue");
    expect(glue?.textContent).toContain("。");
    expect(glue?.querySelector(".katex")).not.toBeNull();
  });

  it("标题和收起的题干里直引号成对显示", () => {
    const title = render(<InlineText text={'什么叫"成对"'} />);
    expect(title.container.textContent).toBe("什么叫“成对”");
    const question = render(<InlineMarkdown markdown={'为什么说"没有伴"？'} />);
    expect(question.container.textContent).toBe("为什么说“没有伴”？");
  });
});
