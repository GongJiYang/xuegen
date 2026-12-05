import { describe, expect, it } from "vitest";
import { withActionMarker, withPreface } from "./action-marker.js";
import { composeOutgoing } from "./compose-outgoing.js";

describe("composeOutgoing", () => {
  it("puts an ordinary note in front of the learner's words", () => {
    expect(composeOutgoing("文字", "[note]", null)).toBe("[note] 文字");
  });

  it("puts a note after a /skill command so Pi still expands the skill", () => {
    expect(composeOutgoing("/skill:cycle-plan 给出简报", "[note]", null)).toBe(
      "/skill:cycle-plan [note] 给出简报",
    );
  });

  it("puts a staged preface after the /skill command, in front of the request", () => {
    const preface = withActionMarker("（以下是脚本整理的昨天交接）", "handoff");
    const text = "/skill:cycle-plan 给出简报⟦xuegen:brief⟧";
    const composed = composeOutgoing(text, null, preface);
    expect(composed.startsWith("/skill:cycle-plan ")).toBe(true);
    expect(composed.slice("/skill:cycle-plan ".length)).toBe(withPreface(preface, "给出简报⟦xuegen:brief⟧"));
  });

  it("puts both a note and a preface after the /skill command", () => {
    const preface = withActionMarker("（以下是脚本整理的昨天交接）", "handoff");
    expect(composeOutgoing("/skill:cycle-plan 给出简报", "[note]", preface)).toBe(
      `/skill:cycle-plan [note] ${withPreface(preface, "给出简报")}`,
    );
  });

  it("does not leave extra spaces when the message is only a command", () => {
    expect(composeOutgoing("/skill:cycle-plan", null, null)).toBe("/skill:cycle-plan");
  });

  it("keeps a note when the message is only a command", () => {
    expect(composeOutgoing("/skill:cycle-plan", "[note]", null)).toBe("/skill:cycle-plan [note]");
  });

  it("keeps a staged preface when the message is only a command", () => {
    const preface = withActionMarker("（以下是脚本整理的昨天交接）", "handoff");
    expect(composeOutgoing("/skill:cycle-plan", null, preface)).toBe(`/skill:cycle-plan ${preface}`);
  });
});
