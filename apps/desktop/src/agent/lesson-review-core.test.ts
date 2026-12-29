import { describe, expect, it } from "vitest";
import { parseReviewReply } from "./lesson-review-core.js";

const MODEL = { id: "m", same: false };
const issue = (claim: string, wrong?: boolean): Record<string, unknown> => ({
  claim,
  book: "原文",
  fix: "改法",
  ...(wrong === undefined ? {} : { wrong }),
});

function parse(issues: unknown[]): ReturnType<typeof parseReviewReply> {
  return parseReviewReply(JSON.stringify({ verdict: "doubt", issues }), MODEL);
}

describe("parseReviewReply", () => {
  it("drops issues the reviewer itself marks as not wrong", () => {
    const parsed = parse([issue("错的", true), issue("说法不同", false)]);
    expect(parsed).toMatchObject({ ok: true, review: { verdict: "doubt", issues: [{ claim: "错的" }] } });
    expect(parsed.ok && parsed.review.issues).toHaveLength(1);
  });

  it("is ok when nothing is really wrong", () => {
    expect(parse([issue("说法不同", false)])).toMatchObject({ ok: true, review: { verdict: "ok", issues: [] } });
  });

  it("keeps issues from replies without the wrong field", () => {
    expect(parse([issue("旧格式")])).toMatchObject({ ok: true, review: { verdict: "doubt" } });
  });
});
