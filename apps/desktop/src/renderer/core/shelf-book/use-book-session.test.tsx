// useBookSession 的测试（shelf-1206 ②）：一本书一个会话，一直用同一个，不按天换；
// 新开的书的会话不自动发话，用户第一句才套上书的上下文与标记。
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { DEFAULT_DESKTOP_SETTINGS, type DesktopSettings } from "@shared/protocol.js";
import type { ChatMessage } from "@shared/protocol.js";
import type { ChatController } from "../chat/useChat.js";
import { setTodayOverride } from "../today.js";
import { splitActionMarker } from "../chat/action-marker.js";
import { bookStrings } from "./strings.js";
import { useBookSession, type BookSession } from "./use-book-session.js";
import type { SettingsPatch } from "../settings/use-settings.js";

const TODAY = "2026-11-17";

function settingsWith(
  bookSessions: Record<string, string>,
  bookShorts: Record<string, string> = {},
): DesktopSettings {
  return { ...DEFAULT_DESKTOP_SETTINGS, bookSessions, bookShorts };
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
      Promise.resolve(file === null ? "/sessions/new-book.jsonl" : file),
    ),
    guardSwitch: vi.fn((run: () => void) => run()),
    ...overrides,
  } as unknown as ChatController & {
    send: ReturnType<typeof vi.fn>;
    sendCommand: ReturnType<typeof vi.fn>;
    openSession: ReturnType<typeof vi.fn>;
    guardSwitch: ReturnType<typeof vi.fn>;
  };
}

let captured: BookSession | null = null;

function Harness({
  controller,
  settings,
  update = vi.fn(),
  setActiveCourse = vi.fn(),
}: {
  controller: ChatController;
  settings: DesktopSettings;
  update?: (patch: SettingsPatch) => void;
  setActiveCourse?: (slug: string | null) => void;
}) {
  const bookSession = useBookSession({ controller, settings, update, setActiveCourse });
  useEffect(() => {
    captured = bookSession;
  });
  return null;
}

beforeEach(() => {
  setTodayOverride(TODAY);
  captured = null;
});

afterEach(() => {
  setTodayOverride(null);
  captured = null;
  vi.restoreAllMocks();
});

function lastPatch(update: ReturnType<typeof vi.fn>): Partial<DesktopSettings> {
  const input = update.mock.calls.at(-1)?.[0];
  if (typeof input === "function") return input(DEFAULT_DESKTOP_SETTINGS);
  return input ?? {};
}

describe("useBookSession — 打开书的会话", () => {
  it("starts an empty session and remembers its file", async () => {
    const controller = fakeController();
    const update = vi.fn();
    render(<Harness controller={controller} settings={settingsWith({})} update={update} />);
    await act(async () => {});
    act(() => captured?.open("epp", "Epp"));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "book", slug: "epp" });
    // 文件与书短名一起记下：会话列表只能从这里拿到陪读 / 写要点会话的书名。
    expect(lastPatch(update)).toEqual({
      bookSessions: { epp: "/sessions/new-book.jsonl" },
      bookShorts: { epp: "Epp" },
    });
  });

  it("reopens the remembered file without writing settings again", async () => {
    const controller = fakeController();
    const update = vi.fn();
    render(
      <Harness
        controller={controller}
        settings={settingsWith({ epp: "/sessions/epp.jsonl" }, { epp: "Epp" })}
        update={update}
      />,
    );
    await act(async () => {});
    act(() => captured?.open("epp", "Epp"));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledWith("/sessions/epp.jsonl", {
      kind: "book",
      slug: "epp",
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("keeps the same file when the book is opened again later", async () => {
    const controller = fakeController();
    const update = vi.fn();
    const first = render(<Harness controller={controller} settings={settingsWith({})} update={update} />);
    await act(async () => {});
    act(() => captured?.open("epp", "Epp"));
    await act(async () => {});

    // The next day the settings carry the file the first open remembered.
    setTodayOverride("2026-11-18");
    first.rerender(
      <Harness
        controller={controller}
        settings={settingsWith({ epp: "/sessions/new-book.jsonl" }, { epp: "Epp" })}
        update={update}
      />,
    );
    act(() => captured?.open("epp", "Epp"));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenLastCalledWith("/sessions/new-book.jsonl", {
      kind: "book",
      slug: "epp",
    });
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("names the pending book while the fresh session is empty", async () => {
    const controller = fakeController({ sessionFile: "/sessions/new-book.jsonl" });
    render(<Harness controller={controller} settings={settingsWith({})} />);
    await act(async () => {});
    act(() => captured?.open("epp", "Epp"));
    await act(async () => {});
    expect(captured?.current).toEqual({ slug: "epp", short: "Epp" });
  });

  it("starts a new session when the remembered file no longer opens", async () => {
    // The agent answers `open-session` with the file it actually opened; a
    // remembered file that is gone comes back as null (nothing opened).
    const controller = fakeController({
      openSession: vi.fn((file: string | null) =>
        Promise.resolve(file === null ? "/sessions/new-book.jsonl" : null),
      ),
    });
    const update = vi.fn();
    render(
      <Harness controller={controller} settings={settingsWith({ epp: "/sessions/gone.jsonl" })} update={update} />,
    );
    await act(async () => {});
    act(() => captured?.open("epp", "Epp"));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenNthCalledWith(1, "/sessions/gone.jsonl", {
      kind: "book",
      slug: "epp",
    });
    expect(controller.openSession).toHaveBeenNthCalledWith(2, null, { kind: "book", slug: "epp" });
    expect(update).not.toHaveBeenCalled();
  });

  it("remembers the new book file once it has content", async () => {
    const controller = fakeController({
      openSession: vi.fn((file: string | null) =>
        Promise.resolve(file === null ? "/sessions/new-book.jsonl" : null),
      ),
    });
    const update = vi.fn();
    const view = render(
      <Harness controller={controller} settings={settingsWith({ epp: "/sessions/gone.jsonl" })} update={update} />,
    );
    await act(async () => {});
    act(() => captured?.open("epp", "Epp"));
    await act(async () => {});
    expect(update).not.toHaveBeenCalled();

    (controller as unknown as { sessionFile: string; messages: ChatMessage[] }).sessionFile = "/sessions/new-book.jsonl";
    (controller as unknown as { messages: ChatMessage[] }).messages = [
      { id: "m1", role: "user", markdown: "问一句", streaming: false, toolCalls: [] },
    ];
    view.rerender(
      <Harness controller={controller} settings={settingsWith({ epp: "/sessions/gone.jsonl" })} update={update} />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(lastPatch(update)).toEqual({
      bookSessions: { epp: "/sessions/new-book.jsonl" },
      bookShorts: { epp: "Epp" },
    });
  });

  it("does not take over an empty file when the remembered one silently opened another", async () => {
    const controller = fakeController({
      openSession: vi.fn((file: string | null) =>
        Promise.resolve(file === null ? "/sessions/new-book.jsonl" : "/sessions/replaced.jsonl"),
      ),
    });
    const update = vi.fn();
    render(
      <Harness controller={controller} settings={settingsWith({ epp: "/sessions/gone.jsonl" })} update={update} />,
    );
    await act(async () => {});
    act(() => captured?.open("epp", "Epp"));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
  });
});

describe("useBookSession — 第一句带书的上下文", () => {
  it("wraps only the first message, then sends as typed", async () => {
    const controller = fakeController({ sessionFile: "/sessions/new-book.jsonl" });
    const view = render(<Harness controller={controller} settings={settingsWith({})} />);
    await act(async () => {});
    act(() => captured?.open("epp", "Epp"));
    await act(async () => {});
    act(() => captured?.send("第 2 段讲什么"));
    const sent = controller.send.mock.calls[0]?.[0] as string;
    expect(sent.startsWith("/skill:reading 这是《Epp》")).toBe(true);
    expect(sent.endsWith("⟦xuegen:book|epp|Epp⟧")).toBe(true);
    expect(splitActionMarker(sent).body.endsWith("第 2 段讲什么")).toBe(true);

    // Once the marked first message is in the transcript, later sends are raw.
    (controller as unknown as { messages: ChatMessage[] }).messages = [
      { id: "m1", role: "user", markdown: sent, streaming: false, toolCalls: [] },
    ];
    view.rerender(<Harness controller={controller} settings={settingsWith({})} />);
    act(() => captured?.send("再问一句"));
    expect(controller.send).toHaveBeenLastCalledWith("再问一句");
  });

  it("sends as typed outside a pending book session", () => {
    const controller = fakeController();
    render(<Harness controller={controller} settings={settingsWith({})} />);
    act(() => captured?.send("你好"));
    expect(controller.send).toHaveBeenCalledWith("你好");
  });

  it("names the book from the marker of an existing transcript", () => {
    const message: ChatMessage = {
      id: "m1",
      role: "user",
      markdown: `${bookStrings.ask("Epp", "epp")}问\n⟦xuegen:book|epp|Epp⟧`,
      streaming: false,
      toolCalls: [],
    };
    render(
      <Harness controller={fakeController({ messages: [message] })} settings={settingsWith({ epp: "/sessions/epp.jsonl" })} />,
    );
    expect(captured?.current).toEqual({ slug: "epp", short: "Epp" });
  });
});

describe("useBookSession — 陪读 / 写要点直接发进书的会话", () => {
  it("reopens the remembered file and sends the message once", async () => {
    const controller = fakeController();
    const update = vi.fn();
    render(
      <Harness
        controller={controller}
        settings={settingsWith({ epp: "/sessions/epp.jsonl" }, { epp: "Epp" })}
        update={update}
      />,
    );
    await act(async () => {});
    const message = "陪我读\n⟦xuegen:accompany|epp|Epp⟧";
    act(() => captured?.openWith("epp", "Epp", message));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledWith("/sessions/epp.jsonl", {
      kind: "book",
      slug: "epp",
    });
    expect(controller.sendCommand).toHaveBeenCalledTimes(1);
    expect(controller.sendCommand).toHaveBeenCalledWith(message);
    expect(update).not.toHaveBeenCalled();
  });

  it("remembers the book's short name alongside its file when starting fresh", async () => {
    // 从今日卡「陪读 →」新开的书的会话，第一句是 accompany 标记（不带书短名）：
    // 会话列表只能从设置里拿书短名，否则标题落成「书」。
    const controller = fakeController();
    const update = vi.fn();
    render(<Harness controller={controller} settings={settingsWith({})} update={update} />);
    await act(async () => {});
    act(() => captured?.openWith("ctm", "CTM", "陪我读这一段\n⟦xuegen:accompany⟧"));
    await act(async () => {});
    expect(lastPatch(update)).toEqual({
      bookSessions: { ctm: "/sessions/new-book.jsonl" },
      bookShorts: { ctm: "CTM" },
    });
  });

  it("does not rewrite the short name when it is unchanged", async () => {
    const controller = fakeController({ sessionFile: "/sessions/ctm.jsonl" });
    const update = vi.fn();
    render(
      <Harness
        controller={controller}
        settings={settingsWith({ ctm: "/sessions/ctm.jsonl" }, { ctm: "CTM" })}
        update={update}
      />,
    );
    await act(async () => {});
    act(() => captured?.open("ctm", "CTM"));
    await act(async () => {});
    expect(update).not.toHaveBeenCalled();
  });

  it("names the book from bookShorts when the open session file is in bookSessions", async () => {
    // 新开一次 App（没有本轮的 recentShorts）也要能叫出书名。
    const controller = fakeController();
    const view = render(
      <Harness
        controller={controller}
        settings={settingsWith({ ctm: "/sessions/ctm.jsonl" }, { ctm: "CTM" })}
      />,
    );
    await act(async () => {});
    (controller as unknown as { sessionFile: string | null }).sessionFile = "/sessions/ctm.jsonl";
    view.rerender(
      <Harness
        controller={controller}
        settings={settingsWith({ ctm: "/sessions/ctm.jsonl" }, { ctm: "CTM" })}
      />,
    );
    expect(captured?.current).toEqual({ slug: "ctm", short: "CTM" });
  });

  it("starts a new session, remembers it, then sends the message as given", async () => {
    const controller = fakeController();
    const update = vi.fn();
    render(<Harness controller={controller} settings={settingsWith({})} update={update} />);
    await act(async () => {});
    const message = "写今天的要点\n⟦xuegen:ask|systems|Systems⟧";
    act(() => captured?.openWith("systems", "Systems", message));
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "book", slug: "systems" });
    expect(lastPatch(update)).toEqual({
      bookSessions: { systems: "/sessions/new-book.jsonl" },
      bookShorts: { systems: "Systems" },
    });
    expect(controller.sendCommand).toHaveBeenCalledTimes(1);
    expect(controller.sendCommand).toHaveBeenCalledWith(message);
    // The caller's message already carries its marker: no `/skill:reading 这是《…》` wrapper.
    expect(controller.sendCommand.mock.calls[0]?.[0]).not.toContain("/skill:reading 这是《");
  });

  it("names the book when the open session file is in bookSessions", async () => {
    const controller = fakeController();
    const view = render(
      <Harness controller={controller} settings={settingsWith({ epp: "/sessions/epp.jsonl" })} />,
    );
    await act(async () => {});
    act(() => captured?.openWith("epp", "Epp", "陪我读\n⟦xuegen:accompany|epp|Epp⟧"));
    await act(async () => {});
    (controller as unknown as { sessionFile: string | null }).sessionFile = "/sessions/epp.jsonl";
    view.rerender(<Harness controller={controller} settings={settingsWith({ epp: "/sessions/epp.jsonl" })} />);
    expect(captured?.current).toEqual({ slug: "epp", short: "Epp" });
  });
});

describe("useBookSession — disabled", () => {
  it("does not switch or send from openWith while disabled", () => {
    const controller = fakeController({ disabled: true });
    render(<Harness controller={controller} settings={settingsWith({})} />);
    act(() => captured?.openWith("epp", "Epp", "陪我读这一段"));
    expect(controller.openSession).not.toHaveBeenCalled();
    expect(controller.sendCommand).not.toHaveBeenCalled();
  });
});
