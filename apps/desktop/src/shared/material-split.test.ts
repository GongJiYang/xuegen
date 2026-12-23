import { describe, expect, it } from "vitest";
import { isMaterialSplitRequest } from "./material-split.js";
import { isHostToAgentMessage } from "./protocol.js";

describe("isMaterialSplitRequest", () => {
  it("accepts a valid material-split request", () => {
    const request = { type: "material-split", requestId: "r1", canvasId: "2026-12-22-01", nodeId: "abc12345" };
    expect(isMaterialSplitRequest(request)).toBe(true);
    expect(isHostToAgentMessage(request)).toBe(true);
  });

  it("rejects missing, empty, malformed and extra fields", () => {
    const invalid: unknown[] = [
      null,
      {},
      { type: "material-split", requestId: "", canvasId: "notes", nodeId: "n1" },
      { type: "material-split", requestId: "r1", canvasId: "bad/id", nodeId: "n1" },
      { type: "material-split", requestId: "r1", canvasId: "notes", nodeId: "" },
      { type: "material-split", requestId: "r1", canvasId: "notes", nodeId: "a\nb" },
      { type: "material-split", requestId: 1, canvasId: "notes", nodeId: "n1" },
      { type: "material-split", requestId: "r1", canvasId: "notes", nodeId: "n1", extra: true },
    ];
    for (const request of invalid) {
      expect(isMaterialSplitRequest(request as Record<string, unknown>), JSON.stringify(request)).toBe(false);
      expect(isHostToAgentMessage(request), JSON.stringify(request)).toBe(false);
    }
  });
});
