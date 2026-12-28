import { describe, expect, it } from "vitest";
import { planAgentExit, planAgentRestart } from "./agent-restart.js";

describe("planAgentRestart", () => {
  it("没在跑就启动", () => {
    expect(planAgentRestart({ running: false, broken: false, quitting: false })).toEqual({ stop: false, start: true });
  });

  it("在跑且没坏就不启动", () => {
    expect(planAgentRestart({ running: true, broken: false, quitting: false })).toEqual({ stop: false, start: false });
  });

  it("在跑但坏了就先结束再启动", () => {
    expect(planAgentRestart({ running: true, broken: true, quitting: false })).toEqual({ stop: true, start: true });
  });

  it("正在退出应用就不启动", () => {
    expect(planAgentRestart({ running: false, broken: false, quitting: true })).toEqual({ stop: false, start: false });
    expect(planAgentRestart({ running: true, broken: true, quitting: true })).toEqual({ stop: false, start: false });
  });
});

describe("planAgentExit", () => {
  it("旧进程的退出回调在新进程启动之后才到：忽略，不清引用也不自动重启", () => {
    const oldProcess = {};
    const newProcess = {};
    expect(
      planAgentExit({ current: newProcess, exited: oldProcess, quitting: false, code: 1, restartCount: 0 }),
    ).toEqual({ action: "ignore" });
    expect(
      planAgentExit({ current: null, exited: oldProcess, quitting: false, code: 1, restartCount: 0 }),
    ).toEqual({ action: "ignore" });
  });

  it("正常退出或应用正在退出都算停了", () => {
    const process = {};
    expect(planAgentExit({ current: process, exited: process, quitting: false, code: 0, restartCount: 0 })).toEqual({
      action: "stopped",
    });
    expect(planAgentExit({ current: process, exited: process, quitting: true, code: 1, restartCount: 0 })).toEqual({
      action: "stopped",
    });
  });

  it("崩溃后三次以内自动重启，超过三次放弃", () => {
    const process = {};
    expect(planAgentExit({ current: process, exited: process, quitting: false, code: 1, restartCount: 0 })).toEqual({
      action: "restart",
      nextCount: 1,
    });
    expect(planAgentExit({ current: process, exited: process, quitting: false, code: 1, restartCount: 2 })).toEqual({
      action: "restart",
      nextCount: 3,
    });
    expect(planAgentExit({ current: process, exited: process, quitting: false, code: 1, restartCount: 3 })).toEqual({
      action: "gaveUp",
      nextCount: 4,
    });
  });
});
