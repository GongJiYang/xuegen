import { describe, expect, it } from "vitest";
import { parseAskAnswer } from "./parse.js";

describe("parseAskAnswer", () => {
  it("repairs LaTeX JSON, normalizes text and keeps a valid answer", () => {
    const raw = JSON.stringify({
      title: String.raw`为什么用 $\sqrt{d_k}$ 缩放`,
      paragraphs: [String.raw`先看 \(\frac{1}{2}\) 和 \texttt{x\_y}`, String.raw`\nfun`],
      summary: "结论。",
    }).replace("\\\\", "\\");
    const parsed = parseAskAnswer(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.title).toBe("为什么用 √d_k 缩放");
    expect(parsed.value.paragraphs[0]).toContain("$\\frac{1}{2}$");
    expect(parsed.value.paragraphs[0]).toContain("`x_y`");
    expect(parsed.value.paragraphs[1]).toBe("\nfun");
  });

  it("truncates extra paragraphs to six and total over 900 at whole paragraphs", () => {
    const many = parseAskAnswer(
      JSON.stringify({ title: "题", paragraphs: Array.from({ length: 8 }, (_, i) => `第${i}段`), summary: "s" }),
    );
    expect(many.ok).toBe(true);
    if (many.ok) expect(many.value.paragraphs).toHaveLength(6);
    const long = parseAskAnswer(
      JSON.stringify({ title: "题", paragraphs: ["字".repeat(400), "字".repeat(400), "字".repeat(200)], summary: "s" }),
    );
    expect(long.ok).toBe(true);
    if (long.ok) {
      expect(long.value.paragraphs).toHaveLength(2);
      expect(long.value.paragraphs.join("")).toHaveLength(800);
    }
  });

  it("rejects missing title, paragraphs or summary", () => {
    expect(parseAskAnswer("not json")).toMatchObject({ ok: false, reason: expect.any(String) });
    expect(parseAskAnswer(JSON.stringify({ title: "", paragraphs: ["x"], summary: "s" })).ok).toBe(false);
    expect(parseAskAnswer(JSON.stringify({ title: "t", paragraphs: [], summary: "s" })).ok).toBe(false);
    expect(parseAskAnswer(JSON.stringify({ title: "t", paragraphs: ["x"], summary: "" })).ok).toBe(false);
  });
});
