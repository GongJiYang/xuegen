import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AgentToHostMessage, SessionStatePayload } from "@shared/protocol.js";
import type { ComposerProps, ShellProps, SkinModule } from "./skins/contract.js";
import { todayKey } from "./core/today.js";

const clientMock = vi.hoisted(() => ({
  data: vi.fn(),
  send: vi.fn(),
  subscribe: vi.fn(),
  getSettings: vi.fn(),
  setSettings: vi.fn(),
}));

vi.mock("./core/client.js", () => ({
  data: clientMock.data,
  send: clientMock.send,
  subscribe: clientMock.subscribe,
  getSettings: clientMock.getSettings,
  setSettings: clientMock.setSettings,
}));

vi.mock("./skins/use-skin.js", () => ({
  useSkin: () => ({ module: FAKE_SKIN, loadedId: "bear", notice: null }),
}));

function FakeEmpty(): null {
  return null;
}

function FakeShell(props: ShellProps) {
  return props.planbook !== null ? (
    <div data-testid="planbook-layout">
      <aside>{props.children}</aside>
    </div>
  ) : (
    <div data-testid="plain-layout">{props.children}</div>
  );
}

function FakeThread(): null {
  return null;
}

function FakeComposer(props: ComposerProps) {
  const [value, setValue] = useState("");
  return (
    <div>
      <textarea
        aria-label="输入"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <button
        type="button"
        disabled={props.disabled || value.trim() === ""}
        onClick={() => {
          const text = value;
          props.onSend(text);
          setValue("");
        }}
      >
        发送
      </button>
    </div>
  );
}

const FAKE_SKIN = {
  slots: {
    Shell: FakeShell,
    Thread: FakeThread,
    Composer: FakeComposer,
    UpdateBar: FakeEmpty,
    DayEditor: FakeEmpty,
    ControlCard: FakeEmpty,
    ControlPanel: FakeEmpty,
  },
  motion: {},
  content: { Node: FakeEmpty },
} as unknown as SkinModule;

const MODEL = { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek V4" };

function stateWith(sessionFile: string | null, sessionId: string | null): SessionStatePayload {
  return {
    cwd: "/tmp",
    model: null,
    sessionFile,
    sessionId,
    role: { kind: "free" },
    streaming: false,
    queuedFollowUps: 0,
    thinkingLevel: null,
    thinkingLevels: [],
  };
}

function openSessionCalls() {
  return clientMock.send.mock.calls.flatMap(([message]) =>
    message.type === "open-session" ? [message] : [],
  );
}

let listeners: ((event: AgentToHostMessage) => void)[] = [];

function emit(event: AgentToHostMessage): void {
  act(() => {
    for (const listener of [...listeners]) listener(event);
  });
}

interface DataRequest {
  kind: string;
  date?: string;
  month?: string;
}

function cycleDay(date: string, cycle: string | null): unknown {
  return {
    date,
    weekday: "周二",
    cycle,
    week: cycle === null ? null : 1,
    type: cycle === null ? null : "深度",
    subject: null,
    course: null,
    aux: null,
    auxCourse: null,
    auxBook: null,
    names: {},
    subjects: {},
    roles: {},
    lessons: [],
    overdue: [],
  };
}

function baseData(request: DataRequest): Promise<unknown> {
  if (request.kind === "cycle.day") {
    const date = request.date ?? todayKey();
    return Promise.resolve({ ok: true, data: cycleDay(date, "C1") });
  }
  if (request.kind === "cycle.month") {
    return Promise.resolve({
      ok: true,
      data: {
        month: request.month ?? "",
        days: {},
        lessons: {},
        names: {},
        subjects: {},
        roles: {},
        cycles: [],
        recovery: [],
      },
    });
  }
  if (request.kind === "sessions.exists") return Promise.resolve({ ok: true, data: false });
  if (request.kind === "sessions.list") return Promise.resolve({ ok: true, data: [] });
  return Promise.resolve({ ok: false, code: "unknown", error: "测试里没有这项数据" });
}

beforeEach(() => {
  listeners = [];
  clientMock.data.mockReset();
  clientMock.send.mockReset();
  clientMock.subscribe.mockReset();
  clientMock.getSettings.mockReset();
  clientMock.setSettings.mockReset();
  clientMock.send.mockImplementation(() => undefined);
  clientMock.getSettings.mockRejectedValue(new Error("测试里不读设置"));
  clientMock.setSettings.mockRejectedValue(new Error("测试里不写设置"));
  clientMock.subscribe.mockImplementation((next) => {
    listeners.push(next);
    return () => {
      listeners = listeners.filter((listener) => listener !== next);
    };
  });
  clientMock.data.mockImplementation(baseData);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("App 接线：第一次 ready 就落在总控，不等模型", () => {
  it("没有模型时打开已经落在总控；模型到了不再开会话，字还在，能发出去", async () => {
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    emit({ type: "ready", state: stateWith(null, "S0"), models: { models: [] } });
    await waitFor(() => expect(openSessionCalls()).toHaveLength(1));
    const requestId = openSessionCalls()[0]?.requestId;
    if (requestId === undefined) throw new Error("no open-session request");
    const opened = "/sessions/control.jsonl";
    emit({ type: "session-opened", requestId, sessionFile: opened });
    emit({ type: "state", state: stateWith(opened, "S1") });
    await waitFor(() => expect(screen.getByTestId("planbook-layout")).toBeTruthy());

    const field = screen.getByLabelText("输入") as HTMLTextAreaElement;
    await userEvent.type(field, "打好的字");
    expect(field.value).toBe("打好的字");
    expect(openSessionCalls()).toHaveLength(1);

    emit({ type: "models", models: { models: [MODEL] } });
    await waitFor(() => expect((screen.getByRole("button", { name: "发送" }) as HTMLButtonElement).disabled).toBe(false));
    expect(openSessionCalls()).toHaveLength(1);
    expect(field.value).toBe("打好的字");

    clientMock.send.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "发送" }));
    expect(clientMock.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: "prompt", text: "打好的字", sessionId: "S1" }),
    );
  });

  it("有模型时打开也只自动跳一次总控", async () => {
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    emit({ type: "ready", state: stateWith(null, "S0"), models: { models: [MODEL] } });
    await waitFor(() => expect(openSessionCalls()).toHaveLength(1));
    const requestId = openSessionCalls()[0]?.requestId;
    if (requestId === undefined) throw new Error("no open-session request");
    const opened = "/sessions/control.jsonl";
    emit({ type: "session-opened", requestId, sessionFile: opened });
    emit({ type: "state", state: stateWith(opened, "S1") });
    await waitFor(() => expect(screen.getByTestId("planbook-layout")).toBeTruthy());

    emit({ type: "models", models: { models: [MODEL] } });
    emit({ type: "state", state: stateWith(opened, "S1") });
    await act(async () => {
      await Promise.resolve();
    });
    expect(openSessionCalls()).toHaveLength(1);
  });

  it("周期数据还在读时不自动开总控，读完只开一次", async () => {
    let resolveDay: (result: unknown) => void = () => undefined;
    let asked = false;
    clientMock.data.mockImplementation((request: DataRequest) => {
      if (request.kind === "cycle.day" && request.date === todayKey()) {
        asked = true;
        return new Promise((resolve) => {
          resolveDay = resolve;
        });
      }
      return baseData(request);
    });
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    emit({ type: "ready", state: stateWith(null, "S0"), models: { models: [MODEL] } });
    await waitFor(() => expect(asked).toBe(true));
    await act(async () => {
      for (let index = 0; index < 6; index += 1) await Promise.resolve();
    });
    expect(openSessionCalls()).toHaveLength(0);

    await act(async () => {
      resolveDay({ ok: true, data: cycleDay(todayKey(), "C1") });
    });
    await waitFor(() => expect(openSessionCalls()).toHaveLength(1));
    await act(async () => {
      for (let index = 0; index < 6; index += 1) await Promise.resolve();
    });
    expect(openSessionCalls()).toHaveLength(1);
  });

  const readyCases: [string, () => Promise<unknown>][] = [
    ["有周期", () => Promise.resolve({ ok: true, data: cycleDay(todayKey(), "C1") })],
    ["没有周期", () => Promise.resolve({ ok: true, data: cycleDay(todayKey(), null) })],
    ["读失败", () => Promise.resolve({ ok: false, code: "script-failed", error: "读不到今天" })],
  ];

  it.each(readyCases)("%s：周期读完只自动开一次总控", async (_name, dayResult) => {
    clientMock.data.mockImplementation((request: DataRequest) => {
      if (request.kind === "cycle.day") return dayResult();
      return baseData(request);
    });
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    emit({ type: "ready", state: stateWith(null, "S0"), models: { models: [MODEL] } });
    await waitFor(() => expect(openSessionCalls()).toHaveLength(1));
    await act(async () => {
      for (let index = 0; index < 6; index += 1) await Promise.resolve();
    });
    expect(openSessionCalls()).toHaveLength(1);
  });
});
