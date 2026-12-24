import { describe, expect, it } from "vitest";
import { isHostToAgentMessage } from "./protocol.js";
import {
  AI_LINK_COLOR,
  LINK_CONTEXT_MAX,
  LINK_LABEL_MAX,
  LINK_PER_SECTION_MAX,
  LINK_WHY_MAX,
  isCanvasLinkRequest,
  type CanvasLinkRequest,
} from "./canvas-link.js";

const request: CanvasLinkRequest = {
  type: "canvas-link",
  requestId: "r1",
  canvasId: "2026-12-22-01",
  nodeId: "c1",
};

describe("canvas-link protocol", () => {
  it("exports the link limits and color", () => {
    expect(LINK_LABEL_MAX).toBe(12);
    expect(LINK_WHY_MAX).toBe(160);
    expect(LINK_PER_SECTION_MAX).toBe(2);
    expect(LINK_CONTEXT_MAX).toBe(24000);
    expect(AI_LINK_COLOR).toBe("6");
  });

  it("accepts a valid request through the guard and protocol", () => {
    expect(isCanvasLinkRequest(request)).toBe(true);
    expect(isCanvasLinkRequest({ ...request, canvasId: "notes" })).toBe(true);
    expect(isHostToAgentMessage(request)).toBe(true);
  });

  it("rejects extra keys, empty ids and bad canvas ids", () => {
    const invalid: unknown[] = [
      null,
      undefined,
      {},
      { ...request, extra: true },
      { ...request, type: "other" },
      { ...request, requestId: "" },
      { ...request, requestId: "  " },
      { ...request, nodeId: "" },
      { ...request, nodeId: "  " },
      { ...request, nodeId: null },
      { ...request, canvasId: "" },
      { ...request, canvasId: "bad/id" },
      { ...request, canvasId: "../x" },
      { ...request, canvasId: "Bad Id" },
    ];
    for (const item of invalid) {
      expect(isCanvasLinkRequest(item), JSON.stringify(item)).toBe(false);
      expect(isHostToAgentMessage(item), JSON.stringify(item)).toBe(false);
    }
  });
});
