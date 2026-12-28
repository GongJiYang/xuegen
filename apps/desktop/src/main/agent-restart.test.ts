import { describe, expect, it } from "vitest";
import { planAgentRestart } from "./agent-restart.js";

describe("planAgentRestart", () => {
  it("does not start when the agent process is alive", () => {
    expect(planAgentRestart({ running: true, quitting: false })).toEqual({
      start: false,
      resetRestartCount: false,
    });
  });

  it("starts and resets the restart count when the agent has stopped", () => {
    expect(planAgentRestart({ running: false, quitting: false })).toEqual({
      start: true,
      resetRestartCount: true,
    });
  });

  it("does not start while the app is quitting", () => {
    expect(planAgentRestart({ running: false, quitting: true })).toEqual({
      start: false,
      resetRestartCount: false,
    });
  });
});
