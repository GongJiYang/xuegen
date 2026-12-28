import { StrictMode, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { KeysOverview, SourceRow } from "@shared/model-sources.js";
import type { ModelInfo } from "@shared/protocol.js";
import { keysStrings } from "../../core/keys/strings.js";
import { ComposerModelContext, ModelChip, type ComposerModel } from "./composer-model.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../../core/client.js", () => ({ data: clientMock.data }));

if (typeof Element.prototype.animate !== "function") {
  Element.prototype.animate = vi.fn(() => ({
    cancel: vi.fn(),
    finish: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    finished: Promise.resolve(),
  })) as unknown as Element["animate"];
  Element.prototype.getAnimations = vi.fn(() => []) as unknown as Element["getAnimations"];
}

const MODELS: ModelInfo[] = [
  { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek Chat" },
  { provider: "gateway", id: "deepseek-chat", name: "DeepSeek Chat（WorkBuddy 网关）" },
];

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

const OVERVIEW: KeysOverview = {
  available: true,
  sources: [GATEWAY],
  tavilyTail: "",
  exaTail: "",
  plainCount: 0,
};

function baseModel(over: Partial<ComposerModel> = {}): ComposerModel {
  return {
    models: MODELS,
    current: MODELS[0] ?? null,
    onSelect: vi.fn(),
    menuRequest: 0,
    requestMenu: vi.fn(),
    ...over,
  };
}

function renderChip(model: ComposerModel) {
  return render(
    <ComposerModelContext.Provider value={model}>
      <ModelChip />
    </ComposerModelContext.Provider>,
  );
}

async function openMenu(): Promise<void> {
  const trigger = screen.getByRole("button", { name: "DeepSeek Chat" });
  await userEvent.pointer({ keys: "[MouseLeft]", target: trigger });
  await screen.findByRole("menu");
}

beforeEach(() => {
  cleanup();
  clientMock.data.mockReset();
  clientMock.data.mockResolvedValue({ ok: true, data: OVERVIEW });
});

describe("ModelChip", () => {
  it("requests keys.overview on open and marks an unreachable source in its group heading", async () => {
    renderChip(baseModel());
    await openMenu();
    await waitFor(() => expect(clientMock.data).toHaveBeenCalledWith({ kind: "keys.overview" }));
    expect(await screen.findByText(`${GATEWAY.name}${keysStrings.menuUnreachable}`)).toBeTruthy();
  });

  it("keeps overview source names as group headings in StrictMode", async () => {
    const named: KeysOverview = {
      ...OVERVIEW,
      sources: [
        {
          ...GATEWAY,
          id: "deepseek",
          name: "我的 DeepSeek",
          kind: "deepseek",
          baseUrl: "https://api.deepseek.com/v1",
          test: "ok",
        },
        GATEWAY,
      ],
    };
    clientMock.data.mockResolvedValue({ ok: true, data: named });
    render(
      <StrictMode>
        <ComposerModelContext.Provider value={baseModel()}>
          <ModelChip />
        </ComposerModelContext.Provider>
      </StrictMode>,
    );
    await openMenu();
    expect(await screen.findByText("我的 DeepSeek")).toBeTruthy();
  });

  it("shows the manage entry last and calls onManage", async () => {
    const onManage = vi.fn();
    renderChip(baseModel({ onManage }));
    await openMenu();
    const item = await screen.findByRole("menuitem", { name: keysStrings.menuManage });
    const items = screen.getAllByRole("menuitem");
    expect(items.at(-1)).toBe(item);
    await userEvent.click(item);
    expect(onManage).toHaveBeenCalledTimes(1);
  });

  it("omits the manage entry without onManage", async () => {
    renderChip(baseModel());
    await openMenu();
    expect(screen.queryByRole("menuitem", { name: keysStrings.menuManage })).toBeNull();
  });

  it("opens when menuRequest increases from 0 to 1", async () => {
    const { rerender } = renderChip(baseModel({ menuRequest: 0 }));
    expect(screen.queryByRole("menu")).toBeNull();
    rerender(
      <ComposerModelContext.Provider value={baseModel({ menuRequest: 1 })}>
        <ModelChip />
      </ComposerModelContext.Provider>,
    );
    expect(await screen.findByRole("menu")).toBeTruthy();
  });

  it("opens on mount for an unprocessed menuRequest, marks it handled on close, and does not reopen after remount", async () => {
    function StatefulChip({ initialHandled }: { initialHandled: number }) {
      const [handled, setHandled] = useState(initialHandled);
      const model = baseModel({
        menuRequest: 1,
        handledMenuRequest: handled,
        onMenuRequestHandled: (request) => setHandled((previous) => Math.max(previous, request)),
      });
      return (
        <ComposerModelContext.Provider value={model}>
          <ModelChip />
        </ComposerModelContext.Provider>
      );
    }
    const first = render(<StatefulChip initialHandled={0} />);
    expect(await screen.findByRole("menu")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    first.unmount();
    render(<StatefulChip initialHandled={1} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("shows the manage entry even when there are no models", async () => {
    const onManage = vi.fn();
    renderChip(baseModel({ models: [], current: null, onManage }));
    await userEvent.pointer({
      keys: "[MouseLeft]",
      target: screen.getByRole("button", { name: /选择模型/}),
    });
    await screen.findByRole("menu");
    const item = await screen.findByRole("menuitem", { name: keysStrings.menuManage });
    await userEvent.click(item);
    expect(onManage).toHaveBeenCalledTimes(1);
  });
});
