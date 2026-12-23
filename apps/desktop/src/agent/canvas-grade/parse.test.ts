import { describe, expect, it } from "vitest";
import { parseGradeResult } from "./parse.js";

describe("parseGradeResult", () => {
  it("accepts right/partial/wrong with text", () => {
    for (const verdict of ["right", "partial", "wrong"] as const) {
      const parsed = parseGradeResult(JSON.stringify({ verdict, text: "说清楚。" }));
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(parsed.value).toEqual({ verdict, text: "说清楚。" });
    }
  });

  it("rejects bad verdict or empty text and retries long text", () => {
    expect(parseGradeResult("not json").ok).toBe(false);
    expect(parseGradeResult(JSON.stringify({ verdict: "maybe", text: "x" })).ok).toBe(false);
    expect(parseGradeResult(JSON.stringify({ verdict: "right", text: "" })).ok).toBe(false);
    const long = parseGradeResult(JSON.stringify({ verdict: "right", text: "字".repeat(201) }));
    expect(long.ok).toBe("retry");
    if (long.ok === "retry") expect([...long.value.text].length).toBeLessThanOrEqual(200);
  });
});
