import { describe, expect, it } from "vitest";
import { isHostToAgentMessage } from "./protocol.js";
import { isCanvasReviewRequest, type CanvasReviewRequest } from "./canvas-review.js";

const request: CanvasReviewRequest = {
  type: "canvas-review",
  requestId: "r1",
  canvasId: "2026-12-22-01",
  nodeId: "c1",
  action: "check",
};

describe("canvas-review guard", () => {
  it("accepts check, fix and keep requests", () => {
    expect(isCanvasReviewRequest(request)).toBe(true);
    expect(isCanvasReviewRequest({ ...request, action: "fix" })).toBe(true);
    expect(isCanvasReviewRequest({ ...request, action: "keep" })).toBe(true);
    expect(isHostToAgentMessage(request)).toBe(true);
  });

  it("rejects bad ids, actions, and extra keys", () => {
    const invalid: unknown[] = [
      null,
      {},
      { ...request, extra: true },
      { ...request, type: "other" },
      { ...request, requestId: "" },
      { ...request, requestId: "  " },
      { ...request, canvasId: "" },
      { ...request, canvasId: "bad/id" },
      { ...request, canvasId: "../x" },
      { ...request, nodeId: "" },
      { ...request, nodeId: "  " },
      { ...request, nodeId: "x".repeat(201) },
      { ...request, nodeId: "a\nb" },
      { ...request, action: "undo" },
      { ...request, action: null },
      { ...request, action: 1 },
    ];
    for (const item of invalid) {
      expect(isCanvasReviewRequest(item), JSON.stringify(item)).toBe(false);
      expect(isHostToAgentMessage(item), JSON.stringify(item)).toBe(false);
    }
  });
});
