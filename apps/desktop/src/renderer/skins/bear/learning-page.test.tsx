import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useCallback, useState } from "react";
import type { DesktopSettings } from "@shared/protocol.js";
import { normalizeLearning, type LearningSettings } from "@shared/learning-flow/settings.js";
import { LearningProvider } from "../../core/settings/learning-context.js";
import type { SettingsPatch } from "../../core/settings/use-settings.js";
import { learningStrings } from "../../core/learning/strings.js";
import { LearningPage } from "./learning-page.js";

afterEach(cleanup);

function Harness({
  initial = {},
  onUpdate,
}: {
  initial?: LearningSettings;
  onUpdate?: (patch: SettingsPatch) => void;
}) {
  const [learning, setLearning] = useState<LearningSettings>(initial);
  const update = useCallback(
    (patch: SettingsPatch) => {
      onUpdate?.(patch);
      setLearning((current) => {
        const currentDesktop = { learning: current } as DesktopSettings;
        const next = typeof patch === "function" ? patch(currentDesktop) : patch;
        return normalizeLearning(next.learning ?? current);
      });
    },
    [onUpdate],
  );
  return (
    <LearningProvider settings={learning} update={update}>
      <LearningPage />
    </LearningProvider>
  );
}

function patchLearning(patch: SettingsPatch, current: LearningSettings): LearningSettings {
  const next = typeof patch === "function" ? patch({ learning: current } as DesktopSettings) : patch;
  return next.learning ?? current;
}

describe("流程与设定页 · 页签", () => {
  it("默认在常用，点整个流程切过去，方向键也能切", async () => {
    render(<Harness />);
    const common = screen.getByRole("tab", { name: learningStrings.tabCommon });
    const flow = screen.getByRole("tab", { name: learningStrings.tabFlow });
    expect(common.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("讲解深浅")).toBeTruthy();
    await userEvent.click(flow);
    expect(flow.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText(learningStrings.legend.skill)).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "课后读" })).toBeNull();
    common.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(flow.getAttribute("aria-selected")).toBe("true");
    await userEvent.keyboard("{ArrowLeft}");
    expect(common.getAttribute("aria-selected")).toBe("true");
  });
});

describe("流程与设定页 · 常用清单", () => {
  it("每类控件点一次都写进 update", async () => {
    const updates: LearningSettings[] = [];
    let current: LearningSettings = {};
    const onUpdate = vi.fn((patch: SettingsPatch) => {
      current = patchLearning(patch, current);
      updates.push(current);
    });
    render(<Harness onUpdate={onUpdate} />);
    const afterRead = screen.getByRole("switch", { name: "课后读" });
    expect(afterRead.getAttribute("aria-checked")).toBe("false");
    await userEvent.click(afterRead);
    expect(afterRead.getAttribute("aria-checked")).toBe("true");

    const depth = screen.getByRole("radiogroup", { name: "讲解深浅" });
    await userEvent.click(within(depth).getByRole("radio", { name: "大白话" }));
    expect(within(depth).getByRole("radio", { name: "大白话" }).getAttribute("aria-checked")).toBe("true");

    const pages = screen.getByText("20 页").parentElement;
    if (pages === null) throw new Error("no pages control");
    await userEvent.click(within(pages).getByRole("button", { name: "多 5 页" }));
    expect(screen.getByText("25 页")).toBeTruthy();
    expect(onUpdate).toHaveBeenCalled();
    expect(updates.at(-1)).toEqual({ depth: "plain", afterRead: true, segmentPages: 25 });
  });

  it("三档支持左右键切换", async () => {
    render(<Harness />);
    const group = screen.getByRole("radiogroup", { name: "讲解深浅" });
    const standard = within(group).getByRole("radio", { name: "标准" });
    standard.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(within(group).getByRole("radio", { name: "深入" }).getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(within(group).getByRole("radio", { name: "深入" }));
    await userEvent.keyboard("{ArrowLeft}");
    expect(within(group).getByRole("radio", { name: "标准" }).getAttribute("aria-checked")).toBe("true");
  });

  it("页数到边界用 aria-disabled，按钮写着少 / 多 5 页", async () => {
    render(<Harness initial={{ segmentPages: 40, dailyPages: 10 }} />);
    const segment = screen.getByText("40 页").parentElement;
    const daily = screen.getByText("10 页").parentElement;
    if (segment === null || daily === null) throw new Error("no pages control");
    const segmentMore = within(segment).getByRole("button", { name: "多 5 页" });
    const segmentLess = within(segment).getByRole("button", { name: "少 5 页" });
    const dailyLess = within(daily).getByRole("button", { name: "少 5 页" });
    const dailyMore = within(daily).getByRole("button", { name: "多 5 页" });
    expect(segmentMore.getAttribute("aria-disabled")).toBe("true");
    expect(segmentMore.hasAttribute("disabled")).toBe(false);
    expect(segmentLess.getAttribute("aria-disabled")).toBeNull();
    expect(segmentLess.hasAttribute("disabled")).toBe(false);
    expect(dailyLess.getAttribute("aria-disabled")).toBe("true");
    expect(dailyLess.hasAttribute("disabled")).toBe(false);
    expect(dailyMore.getAttribute("aria-disabled")).toBeNull();
    expect(dailyMore.hasAttribute("disabled")).toBe(false);
  });

  it("在最大值处点「＋」不写入，按钮仍在焦点", async () => {
    const onUpdate = vi.fn();
    render(<Harness initial={{ segmentPages: 40 }} onUpdate={onUpdate} />);
    const segment = screen.getByText("40 页").parentElement;
    if (segment === null) throw new Error("no pages control");
    const more = within(segment).getByRole("button", { name: "多 5 页" });
    more.focus();
    expect(document.activeElement).toBe(more);
    await userEvent.click(more);
    expect(onUpdate).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(more);
    expect(more.getAttribute("aria-disabled")).toBe("true");
  });

  it("依赖的开关关着时置灰或换说明", () => {
    render(<Harness initial={{ offerCards: false, weekly: false }} />);
    const cardCount = screen.getByRole("radiogroup", { name: "一节课做几张卡" });
    expect(within(cardCount).getByRole("radio", { name: "3–6 张" }).hasAttribute("disabled")).toBe(false);
    expect(screen.getByText("「收课后提议做卡」已关，只在你打 /制卡 时有用")).toBeTruthy();
    const weeklyCount = screen.getByRole("radiogroup", { name: "周核实出几道题" });
    expect(within(weeklyCount).getByRole("radio", { name: "1 道" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("「周核实」已关，这项不起作用")).toBeTruthy();
  });

  it("恢复只恢复这一项，全部恢复默认清空全部且无改动时置灰", async () => {
    render(<Harness initial={{ depth: "deep", afterRead: true }} />);
    const resetAll = screen.getByRole("button", { name: learningStrings.resetAll });
    expect(resetAll.hasAttribute("disabled")).toBe(false);
    const row = screen.getByText("讲解深浅").closest(".bear-learning-row");
    if (!(row instanceof HTMLElement)) throw new Error("no depth row");
    await userEvent.click(within(row).getByRole("button", { name: "恢复" }));
    expect(within(row).getByRole("radio", { name: "标准" }).getAttribute("aria-checked")).toBe("true");
    expect(within(row).queryByRole("button", { name: "恢复" })).toBeNull();
    expect(screen.getByRole("switch", { name: "课后读" }).getAttribute("aria-checked")).toBe("true");
    await userEvent.click(resetAll);
    expect(screen.getByRole("switch", { name: "课后读" }).getAttribute("aria-checked")).toBe("false");
    expect(resetAll.hasAttribute("disabled")).toBe(true);
  });

  it("预览文字跟着设定变，没改就写空提示", async () => {
    render(<Harness />);
    expect(screen.getByText("（没有改动会影响讲课的设定）")).toBeTruthy();
    await userEvent.click(screen.getByRole("switch", { name: "课后读" }));
    const pre = document.querySelector(".bear-learning-say pre");
    expect(pre?.textContent).toContain("收课时把今天讲到的原书页写进课后读。");
    await userEvent.click(screen.getByRole("switch", { name: "课后读" }));
    expect(document.querySelector(".bear-learning-say pre")?.textContent).toBe("（没有改动会影响讲课的设定）");
  });

  it("点一行的恢复后焦点落到这一行的控件上", async () => {
    render(<Harness initial={{ depth: "deep" }} />);
    const row = screen.getByText("讲解深浅").closest(".bear-learning-row");
    if (!(row instanceof HTMLElement)) throw new Error("no depth row");
    await userEvent.click(within(row).getByRole("button", { name: "恢复" }));
    expect(row.querySelector(".bear-learning-row-ctl")?.contains(document.activeElement)).toBe(true);
  });

  it("改完控件和全部恢复默认后焦点还在原控件", async () => {
    render(<Harness initial={{ afterRead: true }} />);
    const sw = screen.getByRole("switch", { name: "课后读" });
    await userEvent.click(sw);
    expect(document.activeElement).toBe(sw);
    const group = screen.getByRole("radiogroup", { name: "讲解深浅" });
    const deep = within(group).getByRole("radio", { name: "深入" });
    await userEvent.click(deep);
    expect(document.activeElement).toBe(deep);
    const resetAll = screen.getByRole("button", { name: learningStrings.resetAll });
    resetAll.focus();
    await userEvent.click(resetAll);
    expect(document.activeElement).toBe(resetAll);
  });
});

describe("流程与设定页 · 整个流程", () => {
  it("首次选中开课，点格子换详情，没有可调的写一句", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("tab", { name: learningStrings.tabFlow }));
    const open = screen.getByRole("button", { name: /开课/ });
    expect(open.getAttribute("aria-pressed")).toBe("true");
    const det = document.querySelector(".bear-learning-det");
    if (!(det instanceof HTMLElement)) throw new Error("no detail");
    expect(within(det).getByText("开课")).toBeTruthy();
    expect(within(det).getByText("读上次留下的、列出这节要讲的")).toBeTruthy();
    expect(within(det).getByText(learningStrings.detailBy)).toBeTruthy();
    expect(within(det).getByText(learningStrings.detailWhen)).toBeTruthy();
    expect(within(det).getByRole("radiogroup", { name: "今日要点" })).toBeTruthy();
    expect(within(det).getByRole("switch", { name: "开场回忆题" })).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: /排期/ }));
    expect(within(det).getByText(learningStrings.detailNone)).toBeTruthy();
  });

  it("关掉的步骤标已关、格子带 data-off；改过的步骤有蓝点", async () => {
    render(<Harness initial={{ weekly: false, depth: "deep" }} />);
    await userEvent.click(screen.getByRole("tab", { name: learningStrings.tabFlow }));
    const weekly = screen.getByRole("button", { name: /周核实/ });
    expect(weekly.hasAttribute("data-off")).toBe(true);
    expect(weekly.textContent).toContain("已关");
    const teach = screen.getByRole("button", { name: /^讲课/ });
    expect(teach.querySelector('[title="你改过"]')).not.toBeNull();
    const cards = screen.getByRole("button", { name: /做卡/ });
    expect(cards.textContent).toContain("可调");
  });

  it("详情里的控件也能改设定", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("tab", { name: learningStrings.tabFlow }));
    const det = document.querySelector(".bear-learning-det");
    if (!(det instanceof HTMLElement)) throw new Error("no detail");
    await userEvent.click(within(det).getByRole("switch", { name: "开场回忆题" }));
    expect(within(det).getByRole("switch", { name: "开场回忆题" }).getAttribute("aria-checked")).toBe("false");
  });
});
