import { describe, expect, it } from "vitest";
import { initialChatState } from "./chat-reducer.js";
import { isComposerDisabled, noticesFor, routeDismiss } from "./view-models.js";
import { MODEL_ERROR_SUMMARIES } from "./model-error.js";

const MODEL = { provider: "anthropic", id: "x", name: "X" };

describe("noticesFor", () => {
  it("surfaces a real error as an alert notice with its detail", () => {
    const notices = noticesFor({
      ...initialChatState,
      agentStatus: "ready",
      models: [MODEL],
      errors: ["429 Too Many Requests"],
    });
    expect(notices).toContainEqual({
      tone: "error",
      text: MODEL_ERROR_SUMMARIES.rate,
      detail: "429 Too Many Requests",
      aboveInput: true,
      buttons: [{ kind: "dismiss", label: "关闭" }],
    });
  });

  it("does not raise an alert for a user stop", () => {
    const stopped = noticesFor({
      ...initialChatState,
      agentStatus: "ready",
      models: [MODEL],
      errors: ["已中止"],
    });
    expect(stopped).toEqual([]);
  });

  it("returns at most one notice", () => {
    const notices = noticesFor({
      ...initialChatState,
      agentStatus: "ready",
      fatal: { error: "boom", gaveUp: false },
      models: [],
      modelsReason: "x",
      swapped: true,
      errors: ["已有 4 个会话在回答，等一个答完再发。"],
    });
    expect(notices).toHaveLength(1);
  });
});

describe("isComposerDisabled", () => {
  it("is true until the agent is ready with a model", () => {
    expect(isComposerDisabled(initialChatState)).toBe(true);
    expect(isComposerDisabled({ ...initialChatState, agentStatus: "ready" })).toBe(true);
    expect(isComposerDisabled({ ...initialChatState, agentStatus: "ready", models: [MODEL] })).toBe(false);
  });

  it("is true while starting, restarting, crashed, stopped, or fatally stopped", () => {
    for (const agentStatus of ["starting", "restarting", "crashed", "stopped"] as const) {
      expect(isComposerDisabled({ ...initialChatState, agentStatus, models: [MODEL] })).toBe(true);
    }
    expect(
      isComposerDisabled({ ...initialChatState, agentStatus: "ready", models: [MODEL], fatal: { error: "boom", gaveUp: false } }),
    ).toBe(true);
  });
});

describe("routeDismiss", () => {
  it("maps a list index past the skin notices to the right target", () => {
    expect(routeDismiss(0, 1, 1, true)).toEqual({ kind: "none" });
    expect(routeDismiss(1, 1, 1, true)).toEqual({ kind: "chat" });
    expect(routeDismiss(2, 1, 1, true)).toEqual({ kind: "freshness" });
    expect(routeDismiss(2, 1, 1, false)).toEqual({ kind: "none" });
    expect(routeDismiss(0, 0, 1, false)).toEqual({ kind: "chat" });
  });
});
