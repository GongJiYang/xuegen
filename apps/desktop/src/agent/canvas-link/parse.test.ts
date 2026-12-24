import { describe, expect, it } from "vitest";
import { parseLinkResult } from "./parse.js";

function raw(value: unknown): string {
  return JSON.stringify(value);
}

describe("parseLinkResult", () => {
  it("accepts to null and weak or missing strength as no link", () => {
    for (const value of [
      { to: null },
      { to: 1, strength: 4, label: "关系", reason: "理由" },
      { to: 1, strength: "5", label: "关系", reason: "理由" },
      { to: 1, label: "关系", reason: "理由" },
    ]) {
      const parsed = parseLinkResult(raw(value), 3);
      expect(parsed.ok).toBe(true);
      if (parsed.ok === true) expect(parsed.value.to).toBeNull();
    }
  });

  it("rejects bad to, short label and empty reason", () => {
    for (const value of [
      { to: 0, strength: 5, label: "关系", reason: "理由" },
      { to: 4, strength: 5, label: "关系", reason: "理由" },
      { to: 1.5, strength: 5, label: "关系", reason: "理由" },
      { to: "1", strength: 5, label: "关系", reason: "理由" },
      { to: 1, strength: 5, label: "", reason: "理由" },
      { to: 1, strength: 5, label: "好", reason: "理由" },
      { to: 1, strength: 5, label: "关系", reason: "   " },
    ]) {
      const parsed = parseLinkResult(raw(value), 3);
      expect(parsed.ok, JSON.stringify(value)).toBe(false);
    }
  });

  it("cleans label quotes and trailing punctuation and enforces its length", () => {
    const cleaned = parseLinkResult(
      raw({ to: 1, strength: 5, label: "「同一招换个地方。」", reason: "前面讲 A，现在讲 B，正好对上。" }),
      2,
    );
    expect(cleaned.ok).toBe(true);
    if (cleaned.ok === true) expect(cleaned.value.label).toBe("同一招换个地方");
    const max = parseLinkResult(
      raw({ to: 1, strength: 5, label: "字".repeat(12), reason: "理由" }),
      2,
    );
    expect(max.ok).toBe(true);
    const tooLong = parseLinkResult(
      raw({ to: 1, strength: 5, label: "字".repeat(13), reason: "理由" }),
      2,
    );
    expect(tooLong.ok).toBe(false);
  });

  it("normalizes reason math and code and clips it to a whole sentence", () => {
    const normalized = parseLinkResult(
      raw({ to: 1, strength: 5, label: "关系", reason: String.raw`先看 $\texttt{a\_b}$ 再看 \(x\)。` }),
      2,
    );
    expect(normalized.ok).toBe(true);
    if (normalized.ok === true) {
      expect(normalized.value.reason).toContain("`a_b`");
      expect(normalized.value.reason).toContain("$x$");
    }
    const long = parseLinkResult(
      raw({ to: 1, strength: 5, label: "关系", reason: `${"字".repeat(100)}。${"字".repeat(100)}。` }),
      2,
    );
    expect(long.ok).toBe(true);
    if (long.ok === true) {
      expect([...long.value.reason].length).toBeLessThanOrEqual(160);
      expect(long.value.reason.endsWith("。")).toBe(true);
    }
    const noStop = parseLinkResult(
      raw({ to: 1, strength: 5, label: "关系", reason: "字".repeat(200) }),
      2,
    );
    expect(noStop.ok).toBe(true);
    if (noStop.ok === true) expect([...noStop.value.reason].length).toBe(160);
  });

  it("retries with a fixed reason when reason mentions numbers or new card", () => {
    for (const reason of ["新卡和它有关。", "这张卡说的是另一回事。", "见 [1] 的解释。", "卡1 里提过。"]) {
      const parsed = parseLinkResult(raw({ to: 1, strength: 5, label: "关系", reason }), 2);
      expect(parsed.ok).toBe("retry");
      if (parsed.ok === "retry") {
        expect(parsed.reason).toBe("reason 里不要提编号和『新卡』，用概念名");
        expect(parsed.value.to).toBe(1);
      }
    }
  });

  it("returns parsed quotes and label on a valid link", () => {
    const parsed = parseLinkResult(
      raw({
        to: 2,
        from_quote: "前句",
        new_quote: "新句",
        strength: 5,
        label: "反过来的流",
        reason: "前面讲 A，现在讲 B，正好对上。",
      }),
      3,
    );
    expect(parsed).toEqual({
      ok: true,
      value: {
        to: 2,
        fromQuote: "前句",
        newQuote: "新句",
        strength: 5,
        label: "反过来的流",
        reason: "前面讲 A，现在讲 B，正好对上。",
      },
    });
  });
});
