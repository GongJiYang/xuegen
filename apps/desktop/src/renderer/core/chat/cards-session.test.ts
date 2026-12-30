import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import { withActionMarker } from "./action-marker.js";
import { isCanvasCardsSession } from "./cards-session.js";

function user(markdown: string): ChatMessage {
  return { id: "u1", role: "user", markdown, streaming: false, toolCalls: [] };
}

describe("isCanvasCardsSession", () => {
  it("recognizes a cards session that carries a course", () => {
    expect(
      isCanvasCardsSession([user(withActionMarker("起草", "cards", { slug: "ctm", title: "CTM" }))]),
    ).toBe(true);
  });

  it("does not treat a cards marker without a course as a canvas cards session", () => {
    expect(isCanvasCardsSession([user(withActionMarker("起草", "cards"))])).toBe(false);
  });

  it("is false without a user message", () => {
    expect(isCanvasCardsSession([])).toBe(false);
  });
});
