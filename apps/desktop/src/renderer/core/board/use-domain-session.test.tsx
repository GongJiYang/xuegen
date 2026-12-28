// useDomainSession 的测试：当前会话是不是领域会话、科目清单只在有人看时加载、
// 打开（或重开今天的）领域会话的两条路径（有今天的行 / 没有今天的行），
// 以及新会话不自动发话、第一问才套上领域标记（B1）。
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { DomainSubject } from "@shared/data-protocol.js";
import type { ChatMessage } from "@shared/protocol.js";
import type { ChatController } from "../chat/useChat.js";
import { setTodayOverride } from "../today.js";
import { strings } from "../strings.js";
import { splitActionMarker } from "../chat/action-marker.js";
import { domainAskMessage } from "./domain.js";
import type { SessionGroup } from "./session-list.js";
import { useDomainSession, type DomainSession } from "./use-domain-session.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const TODAY = "2026-11-15";
const SUBJECTS: DomainSubject[] = [
  { id: "paradigm", title: "编程语言与编程范式", pages: 12, terms: 30, hasSummary: true, latest: null, courses: [] },
  { id: "ctm", title: "计算思维", pages: 5, terms: 9, hasSummary: false, latest: null, courses: [] },
];

function domainMessage(subject = "paradigm", title = "编程语言与编程范式"): ChatMessage {
  return {
    id: "m1",
    role: "user",
    markdown: domainAskMessage(subject, title, "问"),
    streaming: false,
    toolCalls: [],
  };
}

function row(slug: string, file: string) {
  return {
    file,
    time: "09:12",
    kind: "domain" as const,
    slug,
    tag: "问领域",
    title: "编程范式",
    question: null,
    count: 2,
    current: false,
  };
}

function group(date: string, rows: SessionGroup["rows"]): SessionGroup {
  return { date, label: date, rows };
}

function fakeController(overrides: Partial<ChatController> = {}) {
  return {
    sessionFile: null,
    streaming: false,
    messages: [],
    sendCommand: vi.fn(),
    send: vi.fn(),
    disabled: false,
    openSession: vi.fn((file: string | null) =>
      Promise.resolve(file === null ? "/sessions/new-domain.jsonl" : file),
    ),
    // The guard passes the switch straight through unless a test replaces it.
    guardSwitch: vi.fn((run: () => void) => run()),
    ...overrides,
  } as unknown as ChatController & {
    sendCommand: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
    openSession: ReturnType<typeof vi.fn>;
    guardSwitch: ReturnType<typeof vi.fn>;
  };
}

let captured: DomainSession | null = null;

function Harness({
  controller,
  sessionGroups = [],
  enabled = true,
  setActiveCourse = vi.fn(),
}: {
  controller: ChatController;
  sessionGroups?: SessionGroup[];
  enabled?: boolean;
  setActiveCourse?: (slug: string | null) => void;
}) {
  const domainSession = useDomainSession({ controller, sessionGroups, setActiveCourse, enabled });
  useEffect(() => {
    captured = domainSession;
  });
  return null;
}

beforeEach(() => {
  setTodayOverride(TODAY);
  captured = null;
  clientMock.data.mockReset();
  clientMock.data.mockResolvedValue({ ok: true, data: SUBJECTS });
});

afterEach(() => {
  setTodayOverride(null);
  captured = null;
  vi.restoreAllMocks();
});

describe("useDomainSession — 当前会话", () => {
  it("names the subject a 领域 transcript was opened for", () => {
    render(<Harness controller={fakeController({ messages: [domainMessage()] })} />);
    expect(captured?.current).toEqual({ subject: "paradigm", title: "编程语言与编程范式" });
  });

  it("is null for a transcript with no 领域 marker", () => {
    const other: ChatMessage = {
      id: "m1",
      role: "user",
      markdown: "随便问一句",
      streaming: false,
      toolCalls: [],
    };
    render(<Harness controller={fakeController({ messages: [other] })} />);
    expect(captured?.current).toBeNull();
  });
});

describe("useDomainSession — 科目清单", () => {
  it("loads domain.subjects when something shows them", async () => {
    render(<Harness controller={fakeController()} enabled />);
    await act(async () => {});
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "domain.subjects" });
    expect(captured?.subjects).toEqual(SUBJECTS);
  });

  it("sends no request while disabled and stays null", async () => {
    render(<Harness controller={fakeController()} enabled={false} />);
    await act(async () => {});
    expect(clientMock.data).not.toHaveBeenCalled();
    expect(captured?.subjects).toBeNull();
  });

  it("is [] when the request fails", async () => {
    clientMock.data.mockResolvedValue({ ok: false, code: "script-failed", error: "没有 domain.mjs" });
    render(<Harness controller={fakeController()} />);
    await act(async () => {});
    expect(captured?.subjects).toEqual([]);
  });
});

describe("useDomainSession — 打开领域会话", () => {
  it("reopens today's row for the subject and sends nothing", async () => {
    const controller = fakeController();
    const setActiveCourse = vi.fn();
    render(
      <Harness
        controller={controller}
        setActiveCourse={setActiveCourse}
        sessionGroups={[group(TODAY, [row("paradigm", "/sessions/today-domain.jsonl")])]}
      />,
    );
    await act(async () => {});
    act(() => captured?.open("paradigm", "编程语言与编程范式"));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledWith("/sessions/today-domain.jsonl", {
      kind: "domain",
      subject: "paradigm",
    });
    expect(controller.sendCommand).not.toHaveBeenCalled();
    expect(setActiveCourse).toHaveBeenCalledWith(null);
    expect(controller.guardSwitch).toHaveBeenCalled();
  });

  it("starts a new session and sends nothing", async () => {
    const controller = fakeController();
    render(<Harness controller={controller} sessionGroups={[group(TODAY, [])]} />);
    await act(async () => {});
    act(() => captured?.open("ctm", "计算思维"));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "domain", subject: "ctm" });
    expect(controller.sendCommand).not.toHaveBeenCalled();
    expect(controller.send).not.toHaveBeenCalled();
  });

  it("names the pending subject while the fresh session is empty", async () => {
    const controller = fakeController({ sessionFile: "/sessions/new-domain.jsonl" });
    render(<Harness controller={controller} sessionGroups={[group(TODAY, [])]} />);
    await act(async () => {});
    act(() => captured?.open("ctm", "计算思维"));
    await act(async () => {});
    expect(captured?.current).toEqual({ subject: "ctm", title: "计算思维" });
  });

  it("wraps the first question of the fresh session", async () => {
    const controller = fakeController({ sessionFile: "/sessions/new-domain.jsonl" });
    render(<Harness controller={controller} sessionGroups={[group(TODAY, [])]} />);
    await act(async () => {});
    act(() => captured?.open("ctm", "计算思维"));
    await act(async () => {});
    act(() => captured?.send("闭包是什么"));
    expect(controller.send).toHaveBeenCalledWith(domainAskMessage("ctm", "计算思维", "闭包是什么"));
  });

  it("sends the question that came with the open, wrapped, on a fresh session", async () => {
    const controller = fakeController({ sessionFile: "/sessions/new-domain.jsonl" });
    render(<Harness controller={controller} sessionGroups={[group(TODAY, [])]} />);
    await act(async () => {});
    act(() => captured?.open("ctm", "计算思维", "  闭包是什么 "));
    await act(async () => {});
    const sent = controller.send.mock.calls[0]?.[0] as string;
    // The marker rides on the last line; the learner's words are what precedes it.
    const body = splitActionMarker(sent).body;
    expect(body.startsWith(strings.domain.askPrefix("计算思维", "ctm"))).toBe(true);
    expect(body.endsWith("闭包是什么")).toBe(true);
  });

  it("sends the question as typed when today's session is reopened", async () => {
    const controller = fakeController();
    render(
      <Harness
        controller={controller}
        sessionGroups={[group(TODAY, [row("paradigm", "/sessions/today-domain.jsonl")])]}
      />,
    );
    await act(async () => {});
    act(() => captured?.open("paradigm", "编程语言与编程范式", "闭包是什么"));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledWith("/sessions/today-domain.jsonl", {
      kind: "domain",
      subject: "paradigm",
    });
    expect(controller.send).toHaveBeenCalledWith("闭包是什么");
  });

  it("sends as typed outside a pending 领域", () => {
    const controller = fakeController();
    render(<Harness controller={controller} />);
    act(() => captured?.send("你好"));
    expect(controller.send).toHaveBeenCalledWith("你好");
  });

  it("ignores a matching row that is not in today's group", async () => {
    const controller = fakeController();
    render(
      <Harness
        controller={controller}
        sessionGroups={[group("2026-11-14", [row("paradigm", "/sessions/yesterday.jsonl")])]}
      />,
    );
    await act(async () => {});
    act(() => captured?.open("paradigm", "编程语言与编程范式"));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "domain", subject: "paradigm" });
    expect(controller.sendCommand).not.toHaveBeenCalled();
  });

  it("keeps the later subject when an earlier open resolves last", async () => {
    // 12-01 真机出现过一次「问错科目」：第二次点得快，第一次的 .then 晚到。
    const first = { resolve: (_file: string): void => {} };
    const second = { resolve: (_file: string): void => {} };
    const openSession = vi
      .fn()
      .mockImplementationOnce(
        () => new Promise<string>((resolve) => (first.resolve = resolve)),
      )
      .mockImplementationOnce(
        () => new Promise<string>((resolve) => (second.resolve = resolve)),
      );
    const controller = fakeController({ openSession });
    const groups = [group(TODAY, [])];
    const view = render(<Harness controller={controller} sessionGroups={groups} />);
    await act(async () => {});

    act(() => captured?.open("discrete-math", "离散数学"));
    act(() => captured?.open("programming-paradigms", "编程语言与编程范式"));

    // 第二次先回来，第一次后回来。
    await act(async () => second.resolve("/sessions/paradigm.jsonl"));
    await act(async () => first.resolve("/sessions/discrete.jsonl"));

    // 会话文件由控制器决定；改完再渲一次，钩子才按新的文件算「当前」。
    (controller as unknown as { sessionFile: string }).sessionFile = "/sessions/paradigm.jsonl";
    view.rerender(<Harness controller={controller} sessionGroups={groups} />);
    expect(captured?.current).toEqual({ subject: "programming-paradigms", title: "编程语言与编程范式" });
    act(() => captured?.send("x"));
    expect(controller.send).toHaveBeenCalledWith(
      domainAskMessage("programming-paradigms", "编程语言与编程范式", "x"),
    );

    // 过期的那个（第一次的文件）不能冒充当前领域。
    (controller as unknown as { sessionFile: string }).sessionFile = "/sessions/discrete.jsonl";
    view.rerender(<Harness controller={controller} sessionGroups={groups} />);
    expect(captured?.current).toBeNull();
  });
});

describe("useDomainSession — disabled", () => {
  it("does not switch or send when opening with a question while disabled", () => {
    const controller = fakeController({ disabled: true });
    render(<Harness controller={controller} sessionGroups={[group(TODAY, [])]} />);
    act(() => captured?.open("ctm", "计算思维", "闭包是什么"));
    expect(controller.openSession).not.toHaveBeenCalled();
    expect(controller.send).not.toHaveBeenCalled();
  });

  it("still opens a domain session without a question while disabled", async () => {
    const controller = fakeController({ disabled: true });
    render(<Harness controller={controller} sessionGroups={[group(TODAY, [])]} />);
    act(() => captured?.open("ctm", "计算思维"));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "domain", subject: "ctm" });
    expect(controller.send).not.toHaveBeenCalled();
  });
});
