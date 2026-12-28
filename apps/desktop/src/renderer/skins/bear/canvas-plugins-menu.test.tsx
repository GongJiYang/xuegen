import { useState, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasPatch } from "@shared/canvas-doc.js";
import type { CanvasPluginChoices } from "@shared/plugins.js";
import { LearningProvider } from "../../core/settings/learning-context.js";
import { CanvasPluginsProvider } from "../../core/canvas/plugins-context.js";
import { pluginsStrings } from "../../core/canvas/plugins-strings.js";
import { CanvasPluginsMenu } from "./canvas-plugins-menu.js";

afterEach(cleanup);

function Harness({
  initial = {},
  autoLink = true,
  subject = null,
  home = false,
  onApply,
}: {
  initial?: CanvasPluginChoices;
  autoLink?: boolean;
  subject?: string | null;
  home?: boolean;
  onApply?: (patch: CanvasPatch) => void;
}): React.ReactElement {
  const [plugins, setPlugins] = useState<CanvasPluginChoices>(initial);
  const apply = (patch: CanvasPatch): void => {
    onApply?.(patch);
    if (patch.plugins === undefined) return;
    setPlugins((current) => {
      const next: Record<string, boolean> = { ...current };
      for (const [key, value] of Object.entries(patch.plugins ?? {})) {
        if (value === null) delete next[key];
        else next[key] = value;
      }
      return next;
    });
  };
  const wrap = (children: ReactNode): ReactNode => (
    <LearningProvider settings={autoLink ? {} : { autoLink: false }} update={() => undefined}>
      <CanvasPluginsProvider plugins={plugins} home={home}>
        {children}
      </CanvasPluginsProvider>
    </LearningProvider>
  );
  return <>{wrap(<CanvasPluginsMenu choices={plugins} subject={subject} apply={apply} />)}</>;
}

describe("CanvasPluginsMenu", () => {
  it("打开面板显示标题、说明、四行开关和两个底部链接", async () => {
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: pluginsStrings.button });
    await userEvent.click(trigger);
    expect(screen.getByText(pluginsStrings.title)).toBeTruthy();
    expect(screen.getByText(pluginsStrings.subtitle)).toBeTruthy();
    const switches = screen.getAllByRole("switch");
    expect(switches.map((item) => item.getAttribute("aria-label"))).toEqual([
      "讲课",
      "提问",
      "自动连线",
      "找资料",
    ]);
    const knobs = [...document.querySelectorAll<HTMLElement>(".bear-switch")];
    expect(knobs).toHaveLength(4);
    for (const item of knobs) expect(item.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("button", { name: pluginsStrings.onlyCanvas })).toBeTruthy();
    const restore = screen.getByRole("button", { name: pluginsStrings.restoreDefault }) as HTMLButtonElement;
    expect(restore.disabled).toBe(true);
  });

  it("有科目的画布列出课程进度，没科目的不列", async () => {
    const first = render(<Harness subject="discrete-math" home />);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    expect(screen.getAllByRole("switch").map((item) => item.getAttribute("aria-label"))).toEqual([
      "课程进度",
      "讲课",
      "提问",
      "自动连线",
      "找资料",
    ]);
    expect(screen.getByRole("switch", { name: "课程进度" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("顶上一行：下一节是哪节，点了就学")).toBeTruthy();
    first.unmount();
    render(<Harness subject={null} home />);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    expect(screen.getAllByRole("switch").map((item) => item.getAttribute("aria-label"))).toEqual([
      "讲课",
      "提问",
      "自动连线",
      "找资料",
    ]);
    expect(screen.queryByRole("switch", { name: "课程进度" })).toBeNull();
  });

  it("科目画布恢复默认后课程进度又是开", async () => {
    const onApply = vi.fn();
    render(<Harness subject="discrete-math" home initial={{ course: false }} onApply={onApply} />);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    expect(screen.getByRole("switch", { name: "课程进度" }).getAttribute("aria-checked")).toBe("false");
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.restoreDefault }));
    expect(onApply).toHaveBeenLastCalledWith({ plugins: { course: null } });
    expect(screen.getByRole("switch", { name: "课程进度" }).getAttribute("aria-checked")).toBe("true");
  });

  it("拨开关只发 plugins 补丁，面板不关也不弹提示，只变那一个", async () => {
    const onApply = vi.fn();
    render(<Harness onApply={onApply} />);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByRole("switch", { name: "讲课" }));
    expect(onApply).toHaveBeenCalledWith({ plugins: { teach: false } });
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("switch", { name: "讲课" }).getAttribute("aria-checked")).toBe("false");
    expect(
      [...document.querySelectorAll(".bear-switch")].map((item) => item.getAttribute("aria-checked")),
    ).toEqual(["false", "true", "true", "true"]);
    expect(screen.getByText(pluginsStrings.title)).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("点行文字也能切，点开关只算一次", async () => {
    const onApply = vi.fn();
    render(<Harness onApply={onApply} />);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByText("讲课"));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenLastCalledWith({ plugins: { teach: false } });
    await userEvent.click(screen.getByRole("switch", { name: "提问" }));
    expect(onApply).toHaveBeenCalledTimes(2);
    expect(onApply).toHaveBeenLastCalledWith({ plugins: { ask: false } });
  });

  it("空格和回车都能切换开关", async () => {
    const onApply = vi.fn();
    render(<Harness onApply={onApply} />);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    const ask = screen.getByRole("switch", { name: "提问" });
    ask.focus();
    await userEvent.keyboard(" ");
    expect(onApply).toHaveBeenLastCalledWith({ plugins: { ask: false } });
    const link = screen.getByRole("switch", { name: "自动连线" });
    link.focus();
    await userEvent.keyboard("{Enter}");
    expect(onApply).toHaveBeenLastCalledWith({ plugins: { link: false } });
    onApply.mockClear();
    ask.focus();
    await userEvent.keyboard(" ");
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenLastCalledWith({ plugins: { ask: true } });
    onApply.mockClear();
    link.focus();
    await userEvent.keyboard("{Enter}");
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenLastCalledWith({ plugins: { link: true } });
  });

  it("只用画布五个全关；恢复默认清掉自己的选择；没得变时禁用", async () => {
    const onApply = vi.fn();
    render(<Harness initial={{ teach: false, find: false }} onApply={onApply} />);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.onlyCanvas }));
    expect(onApply).toHaveBeenLastCalledWith({
      plugins: { course: false, teach: false, ask: false, link: false, find: false },
    });
    const onlyCanvas = screen.getByRole("button", { name: pluginsStrings.onlyCanvas }) as HTMLButtonElement;
    expect(onlyCanvas.disabled).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.restoreDefault }));
    expect(onApply).toHaveBeenLastCalledWith({
      plugins: { course: null, teach: null, ask: null, link: null, find: null },
    });
  });

  it("流程与设定里 autoLink 关着时自动连线显示成关、禁用并改写说明", async () => {
    const onApply = vi.fn();
    render(<Harness autoLink={false} onApply={onApply} />);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    const link = screen.getByRole("switch", { name: "自动连线" }) as HTMLButtonElement;
    expect(link.disabled).toBe(true);
    expect(link.getAttribute("aria-checked")).toBe("false");
    const row = link.closest<HTMLElement>(".bear-plugins-row")!;
    expect(within(row).getByText(pluginsStrings.autoLinkLocked)).toBeTruthy();
    expect(pluginsStrings.autoLinkLocked).toBe("在「流程与设定」里关着");
    await userEvent.click(row);
    expect(onApply).not.toHaveBeenCalled();
  });

  it("Esc 关面板、焦点回按钮", async () => {
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: pluginsStrings.button });
    await userEvent.click(trigger);
    expect(screen.getByText(pluginsStrings.title)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByText(pluginsStrings.title)).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});
