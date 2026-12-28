import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { KeysOverview, KeysRequest, SourceRow } from "@shared/model-sources.js";
import type { ModelInfo } from "@shared/protocol.js";
import { keysStrings } from "../../core/keys/strings.js";
import { rowMeta } from "../../core/keys/view.js";
import { ComposerModelContext } from "./composer-model.js";
import { KeysSection } from "./keys-section.js";
import {
  KeysFocusContext,
  KeysFocusHandledContext,
  KeysFocusMarkHandledContext,
  KeysFocusTargetContext,
} from "./tiles-context.js";
import { useKeysFocus, type KeysTarget } from "./use-keys-focus.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../../core/client.js", () => ({ data: clientMock.data }));

const DEEPSEEK: SourceRow = {
  id: "deepseek",
  name: "DeepSeek 官方",
  kind: "deepseek",
  baseUrl: "https://api.deepseek.com/v1",
  keyTail: "0098",
  keyStored: "keychain",
  test: "ok",
  models: [{ id: "deepseek-chat", name: "DeepSeek Chat" }],
};

const GATEWAY: SourceRow = {
  id: "gateway",
  name: "WorkBuddy 网关",
  kind: "gateway",
  baseUrl: "http://127.0.0.1:7864/v1",
  keyTail: "3f1a",
  keyStored: "keychain",
  test: "unreachable",
  models: [],
};

const PLAIN: SourceRow = {
  id: "open-design",
  name: "OpenDesign",
  kind: "openai",
  baseUrl: "https://amr-link.open-design.ai/v1",
  keyTail: "91c2",
  keyStored: "plain",
  test: "untested",
  models: [{ id: "od-flash" }],
};

const OVERVIEW: KeysOverview = {
  available: true,
  sources: [DEEPSEEK, GATEWAY, PLAIN],
  tavilyTail: "",
  exaTail: "",
  plainCount: 0,
};

const ok = (data: unknown) => Promise.resolve({ ok: true, data });

function requestsOf(kind: string): KeysRequest[] {
  return clientMock.data.mock.calls
    .map(([request]) => request as KeysRequest)
    .filter((request) => request.kind === kind);
}

function freshOverview(): KeysOverview {
  return { ...OVERVIEW, sources: OVERVIEW.sources.map((row) => ({ ...row })) };
}

function FocusHarness({ show, target }: { show: boolean; target?: KeysTarget }) {
  const { keysFocus, keysFocusTarget, keysFocusHandled, openKeys, markKeysFocusHandled } = useKeysFocus(vi.fn());
  return (
    <>
      <button type="button" onClick={() => openKeys(target)}>
        定位
      </button>
      <button type="button">外面</button>
      <KeysFocusContext.Provider value={keysFocus}>
        <KeysFocusTargetContext.Provider value={keysFocusTarget}>
          <KeysFocusHandledContext.Provider value={keysFocusHandled}>
            <KeysFocusMarkHandledContext.Provider value={markKeysFocusHandled}>
              {show && <KeysSection />}
            </KeysFocusMarkHandledContext.Provider>
          </KeysFocusHandledContext.Provider>
        </KeysFocusTargetContext.Provider>
      </KeysFocusContext.Provider>
    </>
  );
}

function renderSection(model?: {
  models: ModelInfo[];
  current: ModelInfo | null;
  onSelect: (provider: string, id: string) => void;
}) {
  const content = <KeysSection />;
  return render(
    model === undefined ? (
      content
    ) : (
      <ComposerModelContext.Provider value={{ ...model, menuRequest: 0, requestMenu: vi.fn() }}>
        {content}
      </ComposerModelContext.Provider>
    ),
  );
}

beforeEach(() => {
  cleanup();
  clientMock.data.mockReset();
});

describe("KeysSection", () => {
  it("总览三行显示名字和 meta，ok 那段是 ok 色调", async () => {
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(OVERVIEW) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    const { container } = renderSection();
    await waitFor(() => expect(container.querySelectorAll(".bear-keys-row[data-test]").length).toBe(3));
    for (const row of [DEEPSEEK, GATEWAY, PLAIN]) {
      const item = container.querySelector(`.bear-keys-row[data-test="${row.test}"]`);
      if (!(item instanceof HTMLElement)) throw new Error(`no row for ${row.name}`);
      expect(item.querySelector(".bear-keys-name")?.textContent).toContain(row.name);
      const meta = item.querySelector(".bear-keys-meta");
      expect(meta?.textContent).toBe(rowMeta(row));
    }
    const okRow = container.querySelector('.bear-keys-row[data-test="ok"]');
    if (!(okRow instanceof HTMLElement)) throw new Error("no ok row");
    const state = okRow.querySelector(".bear-keys-meta span");
    expect(state?.getAttribute("data-tone")).toBe("ok");
  });

  it("有明文密钥时点搬进钥匙串会发请求并显示搬好了", async () => {
    const initial: KeysOverview = { ...OVERVIEW, plainCount: 2 };
    const next: KeysOverview = { ...OVERVIEW, plainCount: 0 };
    clientMock.data.mockImplementation((request: KeysRequest) => {
      if (request.kind === "keys.overview") return ok(initial);
      if (request.kind === "keys.migrate") return ok({ moved: ["a", "b"], overview: next });
      return Promise.resolve({ ok: false, code: "x", error: "x" });
    });
    renderSection();
    expect(await screen.findByText(keysStrings.migrateAsk(2))).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: keysStrings.migrateYes }));
    expect(requestsOf("keys.migrate")).toHaveLength(1);
    expect(await screen.findByText(keysStrings.migrateDone(2))).toBeTruthy();
  });

  it("点先不搬会藏起提示且不发请求", async () => {
    const initial: KeysOverview = { ...OVERVIEW, plainCount: 2 };
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(initial) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    renderSection();
    expect(await screen.findByText(keysStrings.migrateAsk(2))).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: keysStrings.migrateNo }));
    expect(screen.queryByText(keysStrings.migrateAsk(2))).toBeNull();
    expect(requestsOf("keys.migrate")).toHaveLength(0);
  });

  it("钥匙串不能用时显示说明并禁用加来源", async () => {
    const unavailable: KeysOverview = { ...OVERVIEW, available: false, sources: [] };
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(unavailable) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    renderSection();
    expect(await screen.findByText(keysStrings.unavailable)).toBeTruthy();
    const add = screen.getByRole("button", { name: keysStrings.add });
    expect(add.hasAttribute("disabled")).toBe(true);
  });

  it("点某行测一下发 keys.test，请求不带 apiKey", async () => {
    const one: KeysOverview = { ...OVERVIEW, sources: [DEEPSEEK] };
    clientMock.data.mockImplementation((request: KeysRequest) => {
      if (request.kind === "keys.overview") return ok(one);
      if (request.kind === "keys.test") return ok({ state: "ok", ms: 100, models: ["deepseek-chat"] });
      return Promise.resolve({ ok: false, code: "x", error: "x" });
    });
    renderSection();
    await userEvent.click(await screen.findByRole("button", { name: keysStrings.test }));
    await waitFor(() => expect(requestsOf("keys.test")).toHaveLength(1));
    const request = requestsOf("keys.test")[0];
    if (request?.kind !== "keys.test") throw new Error("no test request");
    expect(request.id).toBe("deepseek");
    expect(request.source).toEqual({
      kind: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
    });
    expect(request.source).not.toHaveProperty("apiKey");
  });

  it("删正在用的来源会问换哪个模型，确定后先换再删", async () => {
    const one: KeysOverview = { ...OVERVIEW, sources: [DEEPSEEK] };
    const next: KeysOverview = { ...OVERVIEW, sources: [] };
    clientMock.data.mockImplementation((request: KeysRequest) => {
      if (request.kind === "keys.overview") return ok(one);
      if (request.kind === "keys.remove") return ok(next);
      return Promise.resolve({ ok: false, code: "x", error: "x" });
    });
    const onSelect = vi.fn();
    const current: ModelInfo = { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek Chat" };
    const alt: ModelInfo = { provider: "open-design", id: "od-flash", name: "OpenDesign Flash" };
    const { container } = renderSection({ models: [current, alt], current, onSelect });
    await waitFor(() => expect(container.querySelector('.bear-keys-row[data-test="ok"]')).not.toBeNull());
    const row = container.querySelector('.bear-keys-row[data-test="ok"]');
    if (!(row instanceof HTMLElement)) throw new Error("no row");
    await userEvent.click(within(row).getByRole("button", { name: keysStrings.remove }));
    expect(screen.getByRole("alert").firstChild?.textContent).toBe(
      keysStrings.removeSwitch(DEEPSEEK.name, alt.name),
    );
    await userEvent.click(screen.getByRole("button", { name: keysStrings.removeSwitchYes }));
    expect(onSelect).toHaveBeenCalledWith("open-design", "od-flash");
    await waitFor(() => expect(requestsOf("keys.remove")).toHaveLength(1));
  });

  it("删正在用的来源点取消什么都不发", async () => {
    const one: KeysOverview = { ...OVERVIEW, sources: [DEEPSEEK] };
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(one) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    const onSelect = vi.fn();
    const current: ModelInfo = { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek Chat" };
    const alt: ModelInfo = { provider: "open-design", id: "od-flash", name: "OpenDesign Flash" };
    const { container } = renderSection({ models: [current, alt], current, onSelect });
    await waitFor(() => expect(container.querySelector('.bear-keys-row[data-test="ok"]')).not.toBeNull());
    const row = container.querySelector('.bear-keys-row[data-test="ok"]');
    if (!(row instanceof HTMLElement)) throw new Error("no row");
    await userEvent.click(within(row).getByRole("button", { name: keysStrings.remove }));
    await userEvent.click(screen.getByRole("button", { name: keysStrings.cancel }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
    expect(requestsOf("keys.remove")).toHaveLength(0);
  });

  it("Tavily 没填时显示提示，点填密钥保存会发 keys.tavily", async () => {
    clientMock.data.mockImplementation((request: KeysRequest) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      if (request.kind === "keys.tavily") return ok({ ...OVERVIEW, tavilyTail: "tv" });
      return Promise.resolve({ ok: false, code: "x", error: "x" });
    });
    renderSection();
    expect(await screen.findByText(keysStrings.tavilyNone)).toBeTruthy();
    const row = screen.getByText(keysStrings.tavilyName).closest("li");
    if (!(row instanceof HTMLElement)) throw new Error("no tavily row");
    await userEvent.click(within(row).getByRole("button", { name: keysStrings.tavilyFill }));
    await userEvent.type(
      screen.getByPlaceholderText(keysStrings.keyPlaceholderNew),
      "tv",
    );
    await userEvent.click(screen.getByRole("button", { name: keysStrings.save }));
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.tavily", apiKey: "tv" }),
    );
  });

  it("Exa 没填时显示提示，点填密钥保存会发 keys.exa", async () => {
    clientMock.data.mockImplementation((request: KeysRequest) => {
      if (request.kind === "keys.overview") return ok(OVERVIEW);
      if (request.kind === "keys.exa") return ok({ ...OVERVIEW, exaTail: "1234" });
      return Promise.resolve({ ok: false, code: "x", error: "x" });
    });
    renderSection();
    expect(await screen.findByText(keysStrings.exaNone)).toBeTruthy();
    const row = screen.getByText(keysStrings.exaName).closest("li");
    if (!(row instanceof HTMLElement)) throw new Error("no exa row");
    expect(within(row).getByText(keysStrings.exaTag)).toBeTruthy();
    await userEvent.click(within(row).getByRole("button", { name: keysStrings.exaFill }));
    await userEvent.type(screen.getByPlaceholderText(keysStrings.keyPlaceholderNew), "exa-1234");
    await userEvent.click(screen.getByRole("button", { name: keysStrings.save }));
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.exa", apiKey: "exa-1234" }),
    );
  });

  it("Exa 填了显示尾号，改和删掉都发 keys.exa", async () => {
    const filled: KeysOverview = { ...OVERVIEW, exaTail: "1234" };
    let changed = false;
    clientMock.data.mockImplementation((request: KeysRequest) => {
      if (request.kind === "keys.overview") return ok(filled);
      if (request.kind === "keys.exa" && request.apiKey !== null) {
        changed = true;
        return ok({ ...OVERVIEW, exaTail: "5678" });
      }
      if (request.kind === "keys.exa") return ok({ ...OVERVIEW, exaTail: "" });
      return Promise.resolve({ ok: false, code: "x", error: "x" });
    });
    renderSection();
    expect(await screen.findByText(keysStrings.exaSet("1234"))).toBeTruthy();
    const row = screen.getByText(keysStrings.exaName).closest("li");
    if (!(row instanceof HTMLElement)) throw new Error("no exa row");
    await userEvent.click(within(row).getByRole("button", { name: keysStrings.edit }));
    await userEvent.type(screen.getByPlaceholderText(keysStrings.keyPlaceholderNew), "exa-5678");
    await userEvent.click(screen.getByRole("button", { name: keysStrings.save }));
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.exa", apiKey: "exa-5678" }),
    );
    expect(changed).toBe(true);
    const latest = screen.getByText(keysStrings.exaName).closest("li");
    if (!(latest instanceof HTMLElement)) throw new Error("no exa row after edit");
    await userEvent.click(within(latest).getByRole("button", { name: keysStrings.remove }));
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.exa", apiKey: null }),
    );
  });

  it("点改把该行变成表单，取消回到行", async () => {
    const one: KeysOverview = { ...OVERVIEW, sources: [DEEPSEEK] };
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(one) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    renderSection();
    await userEvent.click(await screen.findByRole("button", { name: keysStrings.edit }));
    const name = screen.getByLabelText(keysStrings.formName) as HTMLInputElement;
    expect(name.value).toBe(DEEPSEEK.name);
    await userEvent.click(screen.getByRole("button", { name: keysStrings.cancel }));
    expect(screen.queryByLabelText(keysStrings.formName)).toBeNull();
    expect(document.querySelector(`.bear-keys-row[data-test="ok"]`)).not.toBeNull();
  });

  it("给出 source id 时滚到那一行并把焦点放到它的改按钮", async () => {
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(OVERVIEW) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    const scroll = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scroll,
    });
    const { container } = render(
      <KeysFocusContext.Provider value={1}>
        <KeysFocusTargetContext.Provider value={{ kind: "source", id: "gateway" }}>
          <KeysSection />
        </KeysFocusTargetContext.Provider>
      </KeysFocusContext.Provider>,
    );
    const row = await waitFor(() => {
      const found = container.querySelector<HTMLElement>('[data-keys-row="gateway"]');
      if (found === null) throw new Error("no gateway row");
      return found;
    });
    await waitFor(() => expect(scroll).toHaveBeenCalled());
    const edit = within(row).getByRole("button", { name: keysStrings.edit });
    expect(document.activeElement).toBe(edit);
  });

  it("定位后总览换新对象，焦点不动", async () => {
    let count = 0;
    clientMock.data.mockImplementation((request: KeysRequest) => {
      if (request.kind === "keys.overview") {
        count += 1;
        const overview = freshOverview();
        overview.sources = overview.sources.map((row) =>
          row.id === "gateway" ? { ...row, name: `${row.name} ${count}` } : row,
        );
        return ok(overview);
      }
      if (request.kind === "keys.test") return ok({ state: "ok", ms: 100, models: ["deepseek-chat"] });
      return Promise.resolve({ ok: false, code: "x", error: "x" });
    });
    const { container } = render(
      <KeysFocusContext.Provider value={1}>
        <KeysFocusTargetContext.Provider value={{ kind: "source", id: "gateway" }}>
          <KeysSection />
        </KeysFocusTargetContext.Provider>
      </KeysFocusContext.Provider>,
    );
    const row = await waitFor(() => {
      const found = container.querySelector<HTMLElement>('[data-keys-row="gateway"]');
      if (found === null) throw new Error("no gateway row");
      return found;
    });
    const edit = within(row).getByRole("button", { name: keysStrings.edit });
    await waitFor(() => expect(document.activeElement).toBe(edit));
    const deepseekRow = container.querySelector<HTMLElement>('[data-keys-row="deepseek"]');
    if (deepseekRow === null) throw new Error("no deepseek row");
    const test = within(deepseekRow).getByRole("button", { name: keysStrings.test });
    await userEvent.click(test);
    await screen.findByText("WorkBuddy 网关 2");
    expect(document.activeElement).not.toBe(edit);
  });

  it("请求处理过后重新挂载，焦点不动；再请求一次会重新定位", async () => {
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(freshOverview()) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    const { container, rerender } = render(<FocusHarness show target={{ kind: "source", id: "gateway" }} />);
    const locate = screen.getByRole("button", { name: "定位" });
    await userEvent.click(locate);
    const gateway = await waitFor(() => {
      const found = container.querySelector<HTMLElement>('[data-keys-row="gateway"]');
      if (found === null) throw new Error("no gateway row");
      return found;
    });
    const edit = within(gateway).getByRole("button", { name: keysStrings.edit });
    await waitFor(() => expect(document.activeElement).toBe(edit));
    await userEvent.click(screen.getByRole("button", { name: "外面" }));
    rerender(<FocusHarness show={false} target={{ kind: "source", id: "gateway" }} />);
    rerender(<FocusHarness show target={{ kind: "source", id: "gateway" }} />);
    await waitFor(() => expect(container.querySelector('[data-keys-row="gateway"]')).not.toBeNull());
    await waitFor(() => expect(requestsOf("keys.overview")).toHaveLength(2));
    expect(document.activeElement).not.toBe(edit);
    await userEvent.click(screen.getByRole("button", { name: "外面" }));
    await userEvent.click(screen.getByRole("button", { name: "定位" }));
    await waitFor(() => expect(document.activeElement).toBe(within(container.querySelector<HTMLElement>('[data-keys-row="gateway"]')!).getByRole("button", { name: keysStrings.edit })));
  });

  it("来源 id 里带引号也能定位", async () => {
    const quoted: SourceRow = { ...DEEPSEEK, id: 'gateway"quoted', name: "带引号的来源" };
    const overview: KeysOverview = { ...OVERVIEW, sources: [quoted] };
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(overview) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    const { container } = render(
      <KeysFocusContext.Provider value={1}>
        <KeysFocusTargetContext.Provider value={{ kind: "source", id: quoted.id }}>
          <KeysSection />
        </KeysFocusTargetContext.Provider>
      </KeysFocusContext.Provider>,
    );
    const row = await waitFor(() => {
      const found = container.querySelector<HTMLElement>(".bear-keys-row[data-test]");
      if (found === null) throw new Error("no quoted row");
      return found;
    });
    const edit = within(row).getByRole("button", { name: keysStrings.edit });
    await waitFor(() => expect(document.activeElement).toBe(edit));
  });

  it("从找资料小卡点去填密钥时滚到 Exa 一行，焦点在它的按钮", async () => {
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(OVERVIEW) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    const scroll = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scroll,
    });
    const { container } = render(
      <KeysFocusContext.Provider value={1}>
        <KeysFocusTargetContext.Provider value={{ kind: "exa" }}>
          <KeysSection />
        </KeysFocusTargetContext.Provider>
      </KeysFocusContext.Provider>,
    );
    await waitFor(() => expect(container.querySelector('[data-keys-row="exa"]')).not.toBeNull());
    const exaRow = container.querySelector<HTMLElement>('[data-keys-row="exa"]')!;
    expect(exaRow.textContent).toContain(keysStrings.exaName);
    await waitFor(() => expect(scroll).toHaveBeenCalled());
    await waitFor(() => expect(document.activeElement).toBe(within(exaRow).getByRole("button", { name: keysStrings.exaFill })));
  });

  it("去填密钥时滚到模型来源这一节，焦点放在「＋ 加一个来源」", async () => {
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(OVERVIEW) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    const scroll = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scroll,
    });
    render(<FocusHarness show target={{ kind: "models" }} />);
    await userEvent.click(screen.getByRole("button", { name: "定位" }));
    const add = await screen.findByRole("button", { name: keysStrings.add });
    await waitFor(() => expect(scroll).toHaveBeenCalled());
    await waitFor(() => expect(document.activeElement).toBe(add));
  });

  it("钥匙串不能用时去填密钥只滚动，不把焦点放到禁用按钮上", async () => {
    const unavailable: KeysOverview = { ...OVERVIEW, available: false, sources: [] };
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(unavailable) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    const scroll = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scroll,
    });
    render(<FocusHarness show target={{ kind: "models" }} />);
    await userEvent.click(screen.getByRole("button", { name: "定位" }));
    const add = await screen.findByRole("button", { name: keysStrings.add });
    expect(add.hasAttribute("disabled")).toBe(true);
    await waitFor(() => expect(scroll).toHaveBeenCalled());
    expect(document.activeElement).not.toBe(add);
  });

  it("来源找不到时也落到模型来源这一节，不落到 Exa", async () => {
    clientMock.data.mockImplementation((request: KeysRequest) =>
      request.kind === "keys.overview" ? ok(OVERVIEW) : Promise.resolve({ ok: false, code: "x", error: "x" }),
    );
    render(<FocusHarness show target={{ kind: "source", id: "missing" }} />);
    await userEvent.click(screen.getByRole("button", { name: "定位" }));
    const add = await screen.findByRole("button", { name: keysStrings.add });
    await waitFor(() => expect(document.activeElement).toBe(add));
    const exaRow = document.querySelector<HTMLElement>('[data-keys-row="exa"]')!;
    expect(document.activeElement).not.toBe(within(exaRow).getByRole("button", { name: keysStrings.exaFill }));
  });

  it("模型来源定位后总览变了焦点不动", async () => {
    let count = 0;
    clientMock.data.mockImplementation((request: KeysRequest) => {
      if (request.kind === "keys.overview") {
        count += 1;
        const overview = freshOverview();
        overview.sources = overview.sources.map((row) =>
          row.id === "gateway" ? { ...row, name: `${row.name} ${count}` } : row,
        );
        return ok(overview);
      }
      if (request.kind === "keys.test") return ok({ state: "ok", ms: 100, models: ["deepseek-chat"] });
      return Promise.resolve({ ok: false, code: "x", error: "x" });
    });
    render(<FocusHarness show target={{ kind: "models" }} />);
    await userEvent.click(screen.getByRole("button", { name: "定位" }));
    const add = await screen.findByRole("button", { name: keysStrings.add });
    await waitFor(() => expect(document.activeElement).toBe(add));
    const row = document.querySelector<HTMLElement>('.bear-keys-row[data-test="ok"]');
    if (row === null) throw new Error("no deepseek row");
    await userEvent.click(within(row).getByRole("button", { name: keysStrings.test }));
    await screen.findByText("WorkBuddy 网关 2");
    expect(document.activeElement).not.toBe(add);
  });

  it("Exa 定位也只做一次，总览变了焦点不动", async () => {
    let count = 0;
    clientMock.data.mockImplementation((request: KeysRequest) => {
      if (request.kind === "keys.overview") {
        count += 1;
        const overview = freshOverview();
        overview.sources = overview.sources.map((row) =>
          row.id === "gateway" ? { ...row, name: `${row.name} ${count}` } : row,
        );
        return ok(overview);
      }
      if (request.kind === "keys.test") return ok({ state: "ok", ms: 100, models: ["deepseek-chat"] });
      return Promise.resolve({ ok: false, code: "x", error: "x" });
    });
    render(<FocusHarness show target={{ kind: "exa" }} />);
    await userEvent.click(screen.getByRole("button", { name: "定位" }));
    const exaRow = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-keys-row="exa"]');
      if (found === null) throw new Error("no exa row");
      return found;
    });
    const exaButton = within(exaRow).getByRole("button", { name: keysStrings.exaFill });
    await waitFor(() => expect(document.activeElement).toBe(exaButton));
    const row = document.querySelector<HTMLElement>('.bear-keys-row[data-test="ok"]');
    if (row === null) throw new Error("no deepseek row");
    await userEvent.click(within(row).getByRole("button", { name: keysStrings.test }));
    await screen.findByText("WorkBuddy 网关 2");
    expect(document.activeElement).not.toBe(exaButton);
  });
});

