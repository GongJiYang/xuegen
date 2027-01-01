import "./test-element-animate.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Folder } from "../../core/nav/folders.js";
import type * as foldersModule from "../../core/nav/folders.js";
import type { ShellProps } from "../contract.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { navStrings } from "../../core/nav/strings.js";
import { CANVAS_TYPES } from "@shared/canvas-types.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { strings } from "../../core/strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import { ShellWithSidebar } from "./shell-with-sidebar.js";
import * as client from "../../core/client.js";

const FOLDER: Folder = {
  key: "subject:discrete-math",
  name: "离散数学",
  custom: false,
  today: null,
  dot: "none",
  waiting: false,
  rows: [
    {
      file: "e1",
      title: "D5 集合",
      time: "09:00",
      current: true,
      lesson: "D5",
      date: "12-10",
      day: "2026-12-10",
      topic: "集合",
      busy: false,
    },
  ],
};

const CUSTOM_FOLDER: Folder = {
  key: "custom:f1",
  name: "考研",
  custom: true,
  today: null,
  dot: "none",
  waiting: false,
  rows: [],
};

vi.mock("../../core/canvas/use-canvases.js", () => ({
  useCanvases: () => ({
    status: "ready",
    items: [
      { id: "c1", title: "画布一", subject: null, type: "note", created: "2026-12-01T00:00:00.000Z", updated: "2026-12-22T09:00:00.000Z", nodes: 0 },
      { id: "home-discrete", title: "离散数学", subject: "discrete-math", type: "book", home: true, created: "2026-12-01T00:00:00.000Z", updated: "2026-12-22T09:00:00.000Z", nodes: 0 },
    ],
    error: null,
    create: vi.fn(),
    trash: vi.fn(),
    restore: vi.fn(),
    rename: vi.fn(),
    changeType: vi.fn(),
    reload: vi.fn(),
  }),
}));

vi.mock("../../core/nav/folders.js", async (importOriginal) => {
  const actual = await importOriginal<typeof foldersModule>();
  return { ...actual, buildFolders: () => [FOLDER, CUSTOM_FOLDER] };
});

vi.mock("./subject-page.js", () => ({
  SubjectPage: (props: { subjectId: string }) => <div className="fake-subject-page" data-id={props.subjectId} />,
}));

function mockMatchMedia(matches: boolean): void {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  window.matchMedia = vi.fn().mockReturnValue({
    matches,
    media: "(max-width: 1399px)",
    onchange: null,
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void): void => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void): void => {
      listeners.delete(listener);
    },
    addListener: (listener: (event: MediaQueryListEvent) => void): void => {
      listeners.add(listener);
    },
    removeListener: (listener: (event: MediaQueryListEvent) => void): void => {
      listeners.delete(listener);
    },
    dispatchEvent: (): boolean => false,
  });
}

function props(overrides: Partial<ShellProps> = {}): ShellProps {
  return {
    children: <div className="fake-chat" />,
    tabs: { items: [{ key: "control", label: "总控", active: true, busy: false }], onPick: vi.fn() },
    sessionTitle: null,
    control: { mood: "idle" },
    contextUsage: contextUsageView({ tokens: 52_000, contextWindow: 128_000, percent: 40.6 }, false, vi.fn()),
    skins: [{ id: "bear", name: "Bear" }],
    activeSkin: "bear",
    onSelectSkin: vi.fn(),
    bodyFont: "hei",
    onBodyFont: vi.fn(),
    bodyScale: 1,
    onBodyScale: vi.fn(),
    skinOptions: {},
    onSkinOption: vi.fn(),
    onWindowBackground: vi.fn(),
    models: SAMPLE_MODELS,
    currentModel: SAMPLE_MODELS[0] ?? null,
    onSelectModel: vi.fn(),
    thinkingLevel: "medium",
    thinkingLevels: ["low", "medium", "high"],
    onSelectThinking: vi.fn(),
    onNewSession: vi.fn(),
    onOpenSessions: vi.fn(),
    sessions: {
      open: false,
      onOpenChange: vi.fn(),
      status: "ready",
      groups: [],
      onPick: vi.fn(),
      onNew: vi.fn(),
    },
    agentStatus: "ready",
    notices: [],
    onDismissNotice: vi.fn(),
    tools: [{ id: "progress", name: strings.tools.progress, shortcut: "1" }],
    activeTool: null,
    onOpenTool: vi.fn(),
    focusMode: false,
    onToggleFocus: vi.fn(),
    onPrompt: vi.fn(),
    panels: SAMPLE_PANELS,
    planbook: <div className="fake-planbook" />,
    chatOpen: false,
    onToggleChat: vi.fn(),
    ...overrides,
  };
}

async function expand(container: HTMLElement): Promise<void> {
  const toggle = container.querySelector<HTMLButtonElement>(`[aria-label="${navStrings.expand}"]`);
  expect(toggle).not.toBeNull();
  await userEvent.click(toggle!);
  expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("open");
}

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    media: "(max-width: 1399px)",
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("ShellWithSidebar 窄窗浮着侧栏", () => {
  beforeEach(() => mockMatchMedia(true));

  it("浮着时从「＋」建好科目后收回侧栏", async () => {
    const dataSpy = vi.spyOn(client, "data").mockImplementation(((request: { kind: string }) => {
      if (request.kind === "subject.create") {
        return Promise.resolve({
          ok: true,
          data: { ok: true, id: "os", title: "操作系统", created: true, jj: "skipped" },
        });
      }
      if (request.kind === "canvas.openSubject") {
        return Promise.resolve({ ok: true, data: { canvasId: "c1", title: "操作系统", created: false } });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "unexpected" });
    }) as never);
    const { container } = render(<ShellWithSidebar {...props()} />);
    await expand(container);
    await userEvent.click(container.querySelector<HTMLButtonElement>(`[aria-label="${navStrings.create}"]`)!);
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(CANVAS_TYPES[1]!.name) }));
    const input = container.querySelector<HTMLInputElement>(".bear-side-folder-input");
    expect(input).not.toBeNull();
    await userEvent.type(input!, "操作系统{Enter}");
    await waitFor(() => {
      expect(dataSpy).toHaveBeenCalledWith({ kind: "subject.create", title: "操作系统" });
    });
    await waitFor(() => {
      expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("collapsed");
    });
  });

  it("浮着时点一节课收回侧栏", async () => {
    const onPick = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...props({ sessions: { ...props().sessions, onPick, groups: [] } })}
      />,
    );
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("collapsed");
    await expand(container);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("离散数学") }));
    await userEvent.click(await screen.findByRole("menuitem", { name: navStrings.previousChats(1) }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /D5 12-10 集合/ }));
    expect(onPick).toHaveBeenCalledWith("e1");
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("collapsed");
  });

  it("浮着时点文件夹箭头和搜索不收", async () => {
    const { container } = render(<ShellWithSidebar {...props()} />);
    await expand(container);
    const caret = container.querySelector<HTMLButtonElement>(".bear-side-caret-btn");
    expect(caret).not.toBeNull();
    await userEvent.click(caret!);
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("open");
    await userEvent.click(container.querySelector<HTMLButtonElement>(".bear-side-searchrow")!);
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("open");
  });

  it("浮着时点对话区收回", async () => {
    const { container } = render(<ShellWithSidebar {...props()} />);
    await expand(container);
    fireEvent.pointerDown(container.querySelector(".bear-col")!);
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("collapsed");
  });

  it("浮着时点一页、一个科目或技能与设置都收回", async () => {
    const onOpenTool = vi.fn();
    const page = render(<ShellWithSidebar {...props({ onOpenTool })} />);
    await expand(page.container);
    await userEvent.click(page.container.querySelector<HTMLButtonElement>(`[aria-label^="${navStrings.planbook}"]`)!);
    expect(page.container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("planbook");
    expect(page.container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("collapsed");
    cleanup();
    mockMatchMedia(true);
    const subject = render(<ShellWithSidebar {...props()} />);
    await expand(subject.container);
    await userEvent.click(subject.container.querySelector<HTMLButtonElement>('[title="离散数学 · 书籍学习"]')!);
    expect(subject.container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas");
    expect(subject.container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("collapsed");
    cleanup();
    mockMatchMedia(true);
    const skills = render(<ShellWithSidebar {...props({ onOpenTool })} />);
    await expand(skills.container);
    await userEvent.click(skills.container.querySelector<HTMLButtonElement>(`[aria-label^="${navStrings.skills}"]`)!);
    expect(onOpenTool).toHaveBeenCalledWith("skills");
    expect(skills.container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("collapsed");
  });

  it("新建文件夹输入框按 Esc 只取消输入，侧栏仍开着；再按一次收回", async () => {
    const { container } = render(<ShellWithSidebar {...props()} />);
    await expand(container);
    await userEvent.click(container.querySelector<HTMLButtonElement>(`[aria-label="${navStrings.create}"]`)!);
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(CANVAS_TYPES[1]!.name) }));
    const input = container.querySelector<HTMLInputElement>(".bear-side-folder-input");
    expect(input).not.toBeNull();
    await userEvent.type(input!, "新科");
    await userEvent.keyboard("{Escape}");
    expect(container.querySelector(".bear-side-folder-input")).toBeNull();
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("open");
    await userEvent.keyboard("{Escape}");
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("collapsed");
  });

  it("改文件夹名输入框按 Esc 只取消改名，侧栏仍开着；再按一次收回", async () => {
    const { container } = render(<ShellWithSidebar {...props()} />);
    await expand(container);
    const folder = container.querySelector<HTMLElement>('.bear-side-folder[data-key="custom:f1"]')!;
    await userEvent.click(folder.querySelector<HTMLButtonElement>(`[aria-label="${navStrings.rename}"]`)!);
    await userEvent.click(await screen.findByRole("menuitem", { name: navStrings.rename }));
    const input = folder.querySelector<HTMLInputElement>(".bear-side-folder-input");
    expect(input?.value).toBe("考研");
    await userEvent.keyboard("{Escape}");
    expect(folder.querySelector(".bear-side-folder-input")).toBeNull();
    expect(folder.querySelector<HTMLButtonElement>('[title="考研"]')).not.toBeNull();
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("open");
    await userEvent.keyboard("{Escape}");
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("collapsed");
  });

  it("改画布名输入框按 Esc 只取消改名，侧栏仍开着；再按一次收回", async () => {
    const { container } = render(<ShellWithSidebar {...props()} />);
    await expand(container);
    const canvas = container.querySelector<HTMLElement>('.bear-side-row[data-key="canvas:c1"]')!;
    await userEvent.click(
      canvas.querySelector<HTMLButtonElement>(`[aria-label="${canvasStrings.moreActions("画布一")}"]`)!,
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.rename }));
    const input = canvas.querySelector<HTMLInputElement>(".bear-side-row-input");
    expect(input?.value).toBe("画布一");
    await userEvent.keyboard("{Escape}");
    expect(canvas.querySelector(".bear-side-row-input")).toBeNull();
    expect(canvas.querySelector<HTMLButtonElement>('[title="画布一 · 画布笔记"]')).not.toBeNull();
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("open");
    await userEvent.keyboard("{Escape}");
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("collapsed");
  });
});

describe("ShellWithSidebar 宽窗侧栏不受影响", () => {
  it("宽窗点课、点箭头、点对话区都不收", async () => {
    const onPick = vi.fn();
    const { container } = render(
      <ShellWithSidebar {...props({ sessions: { ...props().sessions, onPick, groups: [] } })} />,
    );
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("open");
    await userEvent.click(container.querySelector<HTMLButtonElement>(".bear-side-caret-btn")!);
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("open");
    await userEvent.click(container.querySelector<HTMLButtonElement>(".bear-side-caret-btn")!);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("离散数学") }));
    await userEvent.click(await screen.findByRole("menuitem", { name: navStrings.previousChats(1) }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /D5 12-10 集合/ }));
    expect(onPick).toHaveBeenCalledWith("e1");
    fireEvent.pointerDown(container.querySelector(".bear-col")!);
    expect(container.querySelector(".bear-app")?.getAttribute("data-side")).toBe("open");
  });
});
