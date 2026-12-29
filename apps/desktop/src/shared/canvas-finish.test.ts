import { describe, expect, it } from "vitest";
import { isHostToAgentMessage } from "./protocol.js";
import { isCanvasFinishRequest, type CanvasFinishRequest } from "./canvas-finish.js";

const request: CanvasFinishRequest = {
  type: "canvas-finish",
  requestId: "r1",
  canvasId: "2026-12-22-01",
  lesson: "epp/D10",
  record: "2026-12-29-01",
  action: "write",
};

describe("canvas-finish guard", () => {
  it("accepts write, stop and status requests", () => {
    expect(isCanvasFinishRequest(request)).toBe(true);
    expect(isCanvasFinishRequest({ ...request, action: "stop" })).toBe(true);
    expect(isCanvasFinishRequest({ ...request, action: "status" })).toBe(true);
    expect(isHostToAgentMessage(request)).toBe(true);
  });

  it("rejects bad ids, lesson keys, record ids, actions and extra keys", () => {
    const invalid: unknown[] = [
      null,
      {},
      { ...request, extra: true },
      { ...request, type: "other" },
      { ...request, requestId: "" },
      { ...request, requestId: "  " },
      { ...request, canvasId: "" },
      { ...request, canvasId: "bad/id" },
      { ...request, lesson: "" },
      { ...request, lesson: "D10" },
      { ...request, lesson: "epp/" },
      { ...request, lesson: "epp/D10\n" },
      { ...request, record: "" },
      { ...request, record: "2026-12-29" },
      { ...request, record: "2026-12-29-1" },
      { ...request, record: "2026-13-01-01" },
      { ...request, record: "2026-02-30-01" },
      { ...request, action: "undo" },
      { ...request, action: null },
      { ...request, action: 1 },
    ];
    for (const item of invalid) {
      expect(isCanvasFinishRequest(item), JSON.stringify(item)).toBe(false);
      expect(isHostToAgentMessage(item), JSON.stringify(item)).toBe(false);
    }
  });
});
