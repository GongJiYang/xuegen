import "./test-element-animate.js";
import { useContext, useEffect, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { applySidebarLayoutOp, type SidebarLayout, type SidebarLayoutOp } from "@shared/sidebar-layout.js";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { SubjectRenameRequest, SubjectRenameResult } from "@shared/subject-structure.js";
import type { ShellProps } from "../contract.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { strings } from "../../core/strings.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import { VaultReloadProvider } from "../../core/board/reload-registry.js";
import { resetFinishCore, setPhase, stateKey } from "../../core/canvas/finish-core.js";
import { resetTeachStore, teachKey } from "../../core/canvas/teach-store.js";
import { ensureState, updateState } from "../../core/canvas/teach-state.js";
import { DomainsSinkContext, ShellNavContext, type DomainsSink } from "./tiles-context.js";
import { ShellWithSidebar } from "./shell-with-sidebar.js";
import { useStudyRouteView } from "./study-route.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn(), send: vi.fn(), subscribe: () => () => undefined }));
vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  send: clientMock.send,
  subscribe: clientMock.subscribe,
}));
vi.mock("./subject-page.js", () => ({
  SubjectPage: (props: { subjectId: string; title: string; startTab?: string }) => (
    <div className="fake-subject-page" data-id={props.subjectId} data-tab={props.startTab ?? ""}>
      {props.title}
    </div>
  ),
}));

const NOW = "2027-01-01T00:00:00.000Z";
let layout: SidebarLayout;
let listItems: CanvasListItem[];
let updates: Record<string, unknown>[];
let renameImpl: (request: SubjectRenameRequest) => Promise<unknown>;
let renameCalls: SubjectRenameRequest[];
let openSubjectCalls: number;
let createResult: unknown;
let subjectTitleNow: string;
let failSidebarUpdate: string | null;

function homeCanvas(subject = "math", title = "数学"): CanvasListItem {
  return {
    id: `${subject}-home`,
    title,
    subject,
    type: "book",
    home: true,
    created: NOW,
    updated: NOW,
    worked: NOW,
    nodes: 0,
  };
}

function noteCanvas(id: string, title: string): CanvasListItem {
  return { id, title, subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0 };
}

function baseLayout(over: Partial<SidebarLayout> = {}): SidebarLayout {
  return { version: 1, pins: [], areas: [], loose: [], ...over };
}

function okRename(request: SubjectRenameRequest): { ok: true; data: SubjectRenameResult } {
  const beforeTitle = subjectTitleNow;
  const before = { title: beforeTitle, short: beforeTitle };
  const afterTitle = request.restore?.title ?? request.title;
  const afterShort = afterTitle;
  const result: SubjectRenameResult = {
    ok: true,
    id: request.id,
    changed: true,
    before,
    after: { title: afterTitle, short: afterShort },
    files: [],
    backup: null,
    jj: "skipped",
    canvas: { id: `${request.id}-home`, changed: true, backup: null },
  };
  return { ok: true, data: result };
}

beforeEach(() => {
  layout = baseLayout({ areas: [{ id: "base", name: "基础", items: ["canvas:a", "subject:math", "canvas:b"] }] });
  listItems = [homeCanvas(), noteCanvas("a", "甲"), noteCanvas("b", "乙")];
  updates = [];
  renameCalls = [];
  openSubjectCalls = 0;
  subjectTitleNow = "数学";
  failSidebarUpdate = null;
  createResult = { ok: true, data: { ok: true, id: "math", title: "数学", created: false } };
  renameImpl = async (request) => okRename(request);
  clientMock.data.mockReset();
  clientMock.data.mockImplementation(async (request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return { ok: true, data: listItems };
    if (kind === "canvas.read") {
      const id = request.id as string;
      const item = listItems.find((entry) => entry.id === id);
      if (item === undefined) return { ok: false, code: "invalid-request", error: "找不到画布。" };
      return {
        ok: true,
        data: {
          nodes: [],
          edges: [],
          xuegen: { version: 1, title: item.title, subject: item.subject, home: item.home, created: NOW, updated: NOW, worked: NOW },
          rest: {},
        },
      };
    }
    if (kind === "canvas.trashList") return { ok: true, data: [] };
    if (kind === "sidebar.read") return { ok: true, data: { layout, bad: false } };
    if (kind === "sidebar.update") {
      updates.push(request);
      if (failSidebarUpdate !== null) return { ok: false, code: "invalid-request", error: failSidebarUpdate };
      const before = layout;
      if (request.op === "seed" || request.op === "insert") {
        if (request.op === "seed" && layout === null) layout = request.layout as SidebarLayout;
        return { ok: true, data: { layout: request.layout as SidebarLayout, previous: before, bad: false } };
      }
      if (request.op === "replace") {
        layout = request.next as SidebarLayout;
      } else {
        layout = applySidebarLayoutOp(before, request as unknown as SidebarLayoutOp, "2027-01-02T00:00:00.000Z");
      }
      return { ok: true, data: { layout, previous: before, bad: false } };
    }
    if (kind === "subject.rename") {
      const req = request as unknown as SubjectRenameRequest;
      renameCalls.push(req);
      const result = await renameImpl(req);
      if (result && typeof result === "object" && "ok" in result && (result as { ok: boolean }).ok) {
        subjectTitleNow = (result as unknown as { data: SubjectRenameResult }).data.after.title;
      }
      return result;
    }
    if (kind === "subject.create") return createResult;
    if (kind === "canvas.openSubject") {
      openSubjectCalls += 1;
      listItems = [homeCanvas(request.subject as string, subjectTitleNow), ...listItems.filter((item) => item.id !== `${request.subject as string}-home`)];
      return { ok: true, data: { canvasId: `${request.subject as string}-home`, title: subjectTitleNow, created: false } };
    }
    if (kind === "canvas.create") {
      const id = "new-canvas";
      listItems = [noteCanvas(id, ""), ...listItems];
      return { ok: true, data: { id, doc: { nodes: [], edges: [], xuegen: { version: 1, title: "", subject: null, created: NOW, updated: NOW, worked: NOW }, rest: {} } } };
    }
    if (kind === "course.today") return { ok: true, data: [] };
    if (kind === "sessions.trashList") return { ok: true, data: [] };
    if (kind === "sessions.list") return { ok: true, data: [] };
    return { ok: false, code: "unknown", error: `no handler ${kind}` };
  });
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetFinishCore();
  resetTeachStore();
});

const SINK: DomainsSink = {
  domains: [{ id: "math", title: "数学", courses: ["math-course"] }],
  open: vi.fn(),
  bookSubjects: {},
};

function DomainsGate(): null {
  const setDomains = useContext(DomainsSinkContext);
  useEffect(() => {
    setDomains?.(SINK);
  }, [setDomains]);
  return null;
}

function props(overrides: Partial<ShellProps> = {}): ShellProps {
  return {
    children: null,
    tabs: { items: [{ key: "control", label: "总控", active: true, busy: false }], onPick: vi.fn() },
    sessionTitle: null,
    control: { mood: "idle" },
    contextUsage: contextUsageView({ tokens: 1, contextWindow: 100, percent: 1 }, false, vi.fn()),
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
    sessions: { open: false, onOpenChange: vi.fn(), status: "ready", groups: [], onPick: vi.fn(), onNew: vi.fn() },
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
    planbook: <DomainsGate />,
    chatOpen: false,
    onToggleChat: vi.fn(),
    ...overrides,
  };
}

async function renderShell(overrides: Partial<ShellProps> = {}): Promise<ReturnType<typeof render>> {
  const view = render(
    <VaultReloadProvider>
      <ShellWithSidebar {...props(overrides)} />
    </VaultReloadProvider>,
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return view;
}

function subjectRow(container: HTMLElement): HTMLElement {
  const row = container.querySelector<HTMLElement>('.bear-side-row[data-key="subject:math"]');
  if (row === null) throw new Error("missing subject row");
  return row;
}

async function startRename(container: HTMLElement): Promise<HTMLInputElement> {
  const more = subjectRow(container).querySelector<HTMLButtonElement>(".bear-side-row-more");
  if (more === null) throw new Error("missing more button");
  await userEvent.click(more);
  await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.rename }));
  return screen.getByRole("textbox", { name: navStrings.nameLabel }) as HTMLInputElement;
}

function deferred<T>(): { promise: Promise<T>; resolve(value: T): void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function AskLike(): ReactElement {
  const nav = useContext(ShellNavContext);
  return (
    <button type="button" onClick={() => nav?.openSubject("math")}>
      打开科目资料
    </button>
  );
}

function StudyProbe(): ReactElement {
  const study = useStudyRouteView();
  return (
    <>
      <button type="button" onClick={() => study?.study("math-course", "D1")}>
        学这节
      </button>
      <span data-testid="study-pending">{study?.pending === null || study?.pending === undefined ? "idle" : "pending"}</span>
    </>
  );
}

describe("科目改名界面", () => {
  it("改名成功后马上显示新名，提示带撤销，侧栏位置和选中不变，库重读", async () => {
    const pending = deferred<{ ok: true; data: SubjectRenameResult }>();
    renameImpl = () => pending.promise;
    const { container } = await renderShell();
    const row = subjectRow(container);
    const input = await startRename(container);
    expect(input.value).toBe("数学");
    expect(document.activeElement).toBe(input);
    await userEvent.clear(input);
    await userEvent.type(input, "新数学{Enter}");
    expect(subjectRow(container).textContent).toContain("新数学");
    expect(subjectRow(container).textContent).not.toContain("数学 ·");
    await act(async () => {
      pending.resolve(okRename({ kind: "subject.rename", id: "math", title: "新数学" }));
      await pending.promise;
    });
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(navStrings.renamed("新数学"));
    expect(within(toast).getByRole("button", { name: canvasStrings.undo })).toBeTruthy();
    expect(layout.areas[0]?.items).toEqual(["canvas:a", "subject:math", "canvas:b"]);
    expect(container.querySelectorAll('.bear-side-area[data-area-id="base"] .bear-side-row')).toHaveLength(3);
    const canvasListCalls = clientMock.data.mock.calls.filter((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.list");
    expect(canvasListCalls.length).toBeGreaterThan(1);
    expect(row).toBeTruthy();
  });

  it("撤销把返回的 before 整个交给 restore，名字改回去", async () => {
    let beforeName: { title: string; short: string } | null = null;
    renameImpl = async (request) => {
      if (request.restore !== undefined) {
        return {
          ok: true,
          data: {
            ok: true,
            id: request.id,
            changed: true,
            before: { title: request.restore.title, short: request.restore.short },
            after: { title: request.restore.title, short: request.restore.short },
            files: [],
            backup: null,
            jj: "skipped",
            canvas: { id: "math-home", changed: true, backup: null },
          },
        };
      }
      beforeName = { title: "数学", short: "数" };
      return {
        ok: true,
        data: {
          ok: true,
          id: request.id,
          changed: true,
          before: beforeName,
          after: { title: "新数学", short: "新数学" },
          files: [],
          backup: null,
          jj: "skipped",
          canvas: { id: "math-home", changed: true, backup: null },
        },
      };
    };
    const { container } = await renderShell();
    const input = await startRename(container);
    await userEvent.clear(input);
    await userEvent.type(input, "新数学{Enter}");
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(navStrings.renamed("新数学"));
    await userEvent.click(within(toast).getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(renameCalls).toHaveLength(2));
    expect(renameCalls[1]?.restore).toEqual(beforeName);
    await waitFor(() => expect(subjectRow(container).textContent).toContain("数学"));
  });

  it("计划本短名和新名不同时提示里写出来", async () => {
    renameImpl = async (request) => ({
      ok: true,
      data: {
        ok: true,
        id: request.id,
        changed: true,
        before: { title: "数学", short: "数" },
        after: { title: "高等数学", short: "高数" },
        files: [],
        backup: null,
        jj: "skipped",
        canvas: { id: "math-home", changed: true, backup: null },
      },
    });
    const { container } = await renderShell();
    const input = await startRename(container);
    await userEvent.clear(input);
    await userEvent.type(input, "高等数学{Enter}");
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(navStrings.renamedWithShort("高等数学", "高数"));
  });

  it("失败退回旧名，提示去掉脚本前缀并写原因", async () => {
    const pending = deferred<{ ok: false; code: "script-failed"; error: string }>();
    renameImpl = () => pending.promise;
    const { container } = await renderShell();
    const input = await startRename(container);
    await userEvent.clear(input);
    await userEvent.type(input, "乙{Enter}");
    expect(subjectRow(container).textContent).toContain("乙");
    await act(async () => {
      pending.resolve({ ok: false, code: "script-failed", error: "脚本 cycle-plan/subjects.mjs 执行失败：subjects: 已经有一个科目叫「乙」了" });
      await pending.promise;
    });
    await waitFor(() => expect(subjectRow(container).textContent).toContain("数学"));
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain("已经有一个科目叫「乙」了");
    expect(toast.textContent).not.toContain("脚本");
  });

  it("空的、没改的不发请求；输入法回车不算；连着改两次能成", async () => {
    const { container } = await renderShell();
    let input = await startRename(container);
    await userEvent.keyboard("{Enter}");
    expect(renameCalls).toHaveLength(0);
    input = await startRename(container);
    await userEvent.clear(input);
    await userEvent.keyboard("{Enter}");
    expect(renameCalls).toHaveLength(0);
    input = await startRename(container);
    await userEvent.clear(input);
    await userEvent.type(input, "新名字");
    fireEventKey(input, "Enter", true);
    expect(renameCalls).toHaveLength(0);
    fireEventKey(input, "Enter", false);
    await waitFor(() => expect(renameCalls).toHaveLength(1));
    await waitFor(() => expect(subjectRow(container).textContent).toContain("新名字"));
    const next = await startRename(container);
    await userEvent.clear(next);
    await userEvent.type(next, "再改一次{Enter}");
    await waitFor(() => expect(renameCalls).toHaveLength(2));
    expect(renameCalls[1]?.title).toBe("再改一次");
  });

  it("正在改的时候同一科不能再改", async () => {
    const pending = deferred<{ ok: true; data: SubjectRenameResult }>();
    renameImpl = () => pending.promise;
    const { container } = await renderShell();
    const input = await startRename(container);
    await userEvent.clear(input);
    await userEvent.type(input, "新数学{Enter}");
    const row = subjectRow(container);
    row.querySelector<HTMLButtonElement>(".bear-side-row-main")?.focus();
    await userEvent.keyboard("{F2}");
    expect(screen.queryByRole("textbox", { name: navStrings.nameLabel })).toBeNull();
    expect(renameCalls).toHaveLength(1);
    await act(async () => {
      pending.resolve(okRename({ kind: "subject.rename", id: "math", title: "新数学" }));
      await pending.promise;
    });
  });

  it("展开侧栏用领域上的 + 新建画布笔记：行里直接起名，空着回车留没有标题的画布，画布不抢焦点", async () => {
    layout = baseLayout({ areas: [{ id: "base", name: "基础", items: ["canvas:a"] }] });
    const { container } = await renderShell();
    const area = container.querySelector<HTMLElement>('.bear-side-area[data-area-id="base"]')!;
    await userEvent.click(within(area).getByRole("button", { name: navStrings.createHere }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /画布笔记/ }));
    const input = await screen.findByRole("textbox", { name: navStrings.nameLabel });
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(container.querySelector(".bear-canvas-page-title input")).toBeNull();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("textbox", { name: navStrings.nameLabel })).toBeNull());
    expect(screen.getByTitle("没有标题的画布 · 画布笔记")).toBeTruthy();
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas");
  });

  it("改名后画布标题、科目资料页、窄栏都不重开就变", async () => {
    const { container } = await renderShell();
    await userEvent.click(subjectRow(container).querySelector<HTMLButtonElement>(".bear-side-row-main")!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await waitFor(() => expect(container.querySelector(".bear-title")?.textContent).toContain("数学"));
    const input = await startRename(container);
    await userEvent.clear(input);
    await userEvent.type(input, "新数学{Enter}");
    await waitFor(() => expect(container.querySelector(".bear-title")?.textContent).toContain("新数学"));
    await userEvent.click(screen.getByRole("button", { name: subjectStrings.materialsTop }));
    await waitFor(() => expect(container.querySelector(".fake-subject-page")?.textContent).toContain("新数学"));
    expect(container.querySelector(".bear-title")?.textContent).toContain("新数学");
    window.localStorage.setItem("xuegen.sidebar.collapsed", "1");
  });
});

function fireEventKey(input: HTMLElement, key: string, composing: boolean): void {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  Object.defineProperty(event, "isComposing", { value: composing });
  input.dispatchEvent(event);
}

describe("科目移到回收站和点开先问", () => {
  it("从领域中间移到回收站：消失、提示带撤销、撤销回原位", async () => {
    const { container } = await renderShell();
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("数学") }));
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.moveToTrash }));
    await waitFor(() => expect(updates.some((item) => item.op === "trashItem")).toBe(true));
    expect(updates.find((item) => item.op === "trashItem")).toMatchObject({ op: "trashItem", key: "subject:math" });
    await waitFor(() => expect(container.querySelector('.bear-side-row[data-key="subject:math"]')).toBeNull());
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(navStrings.subjectTrashed);
    await userEvent.click(within(toast).getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(container.querySelector('.bear-side-row[data-key="subject:math"]')).not.toBeNull());
    const keys = [...container.querySelectorAll(".bear-side-area[data-area-id='base'] .bear-side-row")].map((el) => el.getAttribute("data-key"));
    expect(keys).toEqual(["canvas:a", "subject:math", "canvas:b"]);
  });

  it("正在看这一科画布时移走：离开去总控", async () => {
    const onPick = vi.fn();
    const tabs = { items: [{ key: "control", label: "总控", active: true, busy: false }], onPick };
    const { container } = await renderShell({ tabs });
    await userEvent.click(subjectRow(container).querySelector<HTMLButtonElement>(".bear-side-row-main")!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("数学") }));
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.moveToTrash }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBeNull());
    expect(onPick).toHaveBeenCalledWith("control");
  });

  it("正在写学习记录或讲课时不能移", async () => {
    setPhase(stateKey("math-home", "math-course/D1"), "writing", null);
    const first = await renderShell();
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("数学") }));
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.moveToTrash }));
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(navStrings.subjectBusy("数学"));
    expect(updates.some((item) => item.op === "trashItem")).toBe(false);
    first.unmount();
    resetFinishCore();
    ensureState("math-home", "@lesson", "math-course/D1", false);
    updateState(teachKey("math-home", "@lesson", "math-course/D1"), { pendingNext: true });
    await renderShell();
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("数学") }));
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.moveToTrash }));
    expect(await screen.findByText(navStrings.subjectBusy("数学"))).toBeTruthy();
    expect(updates.some((item) => item.op === "trashItem")).toBe(false);
  });

  it("回收站页第一组是科目，数字算进回收站，恢复后不离开页面并提示", async () => {
    layout = baseLayout({ areas: [{ id: "base", name: "基础", items: ["canvas:a", "subject:math"] }] });
    const { container } = await renderShell();
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("数学") }));
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.moveToTrash }));
    await waitFor(() => expect(container.querySelector('.bear-side-row[data-key="subject:math"]')).toBeNull());
    expect(screen.getByTitle(trashStrings.title).textContent).toBe(trashStrings.nav(1));
    await userEvent.click(screen.getByTitle(trashStrings.title));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("trash"));
    const group = container.querySelector(".bear-trash-group");
    expect(group?.textContent).toContain(trashStrings.subjectsGroup);
    expect(group?.textContent).toContain(trashStrings.subjectsNote);
    expect(group?.textContent).toContain("数学");
    expect(group?.textContent).toContain("2027-01-02");
    expect(screen.queryByText(/彻底删除/)).toBeNull();
    await userEvent.click(within(group as HTMLElement).getByRole("button", { name: trashStrings.restore }));
    await waitFor(() => expect(updates.some((item) => item.op === "restoreItem")).toBe(true));
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(navStrings.subjectRestored("数学"));
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("trash");
  });

  it("点到回收站里的科目先问；取消不发请求不换页，恢复并打开后打开原来要去的科目页", async () => {
    layout = baseLayout({ loose: ["subject:math"], trashed: [{ key: "subject:math", at: "2027-01-01T00:00:00.000Z" }] });
    listItems = [noteCanvas("a", "甲")];
    const { container } = await renderShell({
      children: (
        <AskLike />
      ),
    });
    await userEvent.click(await screen.findByRole("button", { name: "打开科目资料" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain(navStrings.restoreSubjectTitle("数学"));
    expect(dialog.textContent).toContain("学习记录和排期都在。");
    const cancel = within(dialog).getByRole("button", { name: navStrings.cancel });
    expect(document.activeElement).toBe(cancel);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "打开科目资料" }));
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBeNull();
    expect(updates.some((item) => item.op === "restoreItem")).toBe(false);
    expect(openSubjectCalls).toBe(0);

    await userEvent.click(screen.getByRole("button", { name: "打开科目资料" }));
    const again = await screen.findByRole("alertdialog");
    await userEvent.click(within(again).getByRole("button", { name: navStrings.restoreSubjectConfirm }));
    await waitFor(() => expect(container.querySelector(".fake-subject-page")?.getAttribute("data-id")).toBe("math"));
    expect(updates.some((item) => item.op === "restoreItem")).toBe(true);
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("subject");
  });

  it("学这节碰到回收站里的科目先问，取消清掉等着的那次学这节", async () => {
    layout = baseLayout({ loose: ["subject:math"], trashed: [{ key: "subject:math", at: "2027-01-01T00:00:00.000Z" }] });
    listItems = [homeCanvas("math", "数学")];
    const lesson = {
      id: "D1",
      date: "2027-01-01",
      plannedDate: "2027-01-01",
      kind: "new" as const,
      content: "集合",
      material: "",
      doneWhen: "",
      done: false,
    };
    const baseImpl = clientMock.data.getMockImplementation()!;
    clientMock.data.mockImplementation(async (request: Record<string, unknown>) => {
      if (request.kind === "course.today") {
        return {
          ok: true,
          data: [
            {
              slug: "math-course",
              title: "数学课",
              hasSchedule: true,
              archived: false,
              todayLesson: null,
              nextLesson: lesson,
              defaultLesson: lesson,
              upcoming: null,
              plannedToday: [],
              overdue: [],
              doneLessons: [],
              week: null,
            },
          ],
        };
      }
      return baseImpl(request);
    });
    const { container } = await renderShell({ children: <StudyProbe /> });
    await userEvent.click(screen.getByRole("button", { name: "学这节" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain(navStrings.restoreSubjectTitle("数学"));
    expect(screen.getByTestId("study-pending").textContent).toBe("pending");
    await userEvent.click(within(dialog).getByRole("button", { name: navStrings.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(screen.getByTestId("study-pending").textContent).toBe("idle"));
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBeNull();
    expect(openSubjectCalls).toBe(0);
    expect(updates.some((item) => item.op === "restoreItem")).toBe(false);
  });

  it("布局还没读到先等，不新建空画布；用 + 新建同名科目也走确认框", async () => {
    const trashed = baseLayout({ loose: ["subject:math"], trashed: [{ key: "subject:math", at: "2027-01-01T00:00:00.000Z" }] });
    layout = trashed;
    listItems = [noteCanvas("a", "甲")];
    const read = deferred<{ ok: true; data: { layout: SidebarLayout; bad: boolean } }>();
    clientMock.data.mockImplementation(async (request: Record<string, unknown>) => {
      const kind = request.kind as string;
      if (kind === "sidebar.read") return read.promise;
      if (kind === "canvas.list") return { ok: true, data: listItems };
      if (kind === "canvas.trashList") return { ok: true, data: [] };
      if (kind === "subject.create") return createResult;
      if (kind === "sidebar.update") {
        updates.push(request);
        const before = layout;
        if (request.op === "seed" || request.op === "insert") {
          return { ok: true, data: { layout: request.layout as SidebarLayout, previous: before, bad: false } };
        }
        if (request.op === "replace") layout = request.next as SidebarLayout;
        else layout = applySidebarLayoutOp(before, request as unknown as SidebarLayoutOp, "2027-01-02T00:00:00.000Z");
        return { ok: true, data: { layout, previous: before, bad: false } };
      }
      if (kind === "canvas.openSubject") {
        openSubjectCalls += 1;
        return { ok: true, data: { canvasId: "math-home", title: "数学", created: true } };
      }
      if (kind === "course.today") return { ok: true, data: [] };
      return { ok: false, code: "unknown", error: `no ${kind}` };
    });
    const { container } = await renderShell();
    await waitFor(() => expect(screen.getByRole("button", { name: navStrings.create })).toBeTruthy());
    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp("书籍学习") }));
    const input = screen.getByPlaceholderText(navStrings.subjectPlaceholder);
    await userEvent.type(input, "数学{Enter}");
    await waitFor(() => expect(clientMock.data).toHaveBeenCalledWith({ kind: "subject.create", title: "数学" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(openSubjectCalls).toBe(0);
    await act(async () => {
      read.resolve({ ok: true, data: { layout: trashed, bad: false } });
      await read.promise;
    });
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain(navStrings.restoreSubjectTitle("数学"));
    await userEvent.click(within(dialog).getByRole("button", { name: navStrings.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(openSubjectCalls).toBe(0);
    expect(updates.some((item) => item.op === "restoreItem")).toBe(false);
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBeNull();
  });
});
