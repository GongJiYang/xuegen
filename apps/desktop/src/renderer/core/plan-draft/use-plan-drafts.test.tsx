// 课程草稿卡的状态：草稿列表 → 卡；按路线直接写库，其余交给学根；丢掉；失败挂回卡上。

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { PlanDraft } from "@shared/plan-draft.js";
import { usePlanDrafts } from "./use-plan-drafts.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const lesson = (index: number) => ({ id: `L${index}`, title: `第 ${index} 章`, from: index * 10 + 1, to: (index + 1) * 10 });

const ROUTE: PlanDraft = {
  slug: "sisper",
  title: "计算理论导引（Sipser）",
  source: { type: "book", ref: "Sipser 第 3 版", shelf: null },
  subject: { id: "theory", name: "计算理论", new: true, layer: null, why: "书名、目录" },
  place: "route",
  routeCycle: "C3",
  days: ["tue", "thu"],
  deadline: null,
  gaps: ["Ch8–Ch10"],
  practice: "book",
  report: { lessons: [lesson(1), lesson(2)], weeks: 6, problems: [] },
};

const NOW: PlanDraft = { ...ROUTE, slug: "now-course", title: "现在这门", place: "now", routeCycle: null };
const PROBABILITY_NOW: PlanDraft = { ...ROUTE, slug: "probability-now", title: "概率论入门", place: "now", routeCycle: "C2" };
const OS_SHELF: PlanDraft = { ...ROUTE, slug: "os-shelf", title: "操作系统导论", place: "shelf", routeCycle: "C4" };

function mockData(drafts: PlanDraft[]) {
  clientMock.data.mockImplementation((request: { kind: string }) => {
    switch (request.kind) {
      case "plan.drafts":
        return Promise.resolve({ ok: true, data: drafts });
      case "plan.draftAccept":
        return Promise.resolve({ ok: true, data: { ok: true, slug: "sisper", place: "route", subject: "计算理论", lessons: 2, jj: "abc" } });
      case "plan.draftDrop":
        return Promise.resolve({ ok: true, data: { ok: true, slug: "sisper", dropped: true } });
      default:
        return Promise.resolve({ ok: false, code: "unknown", error: request.kind });
    }
  });
}

const render = (input: { enabled?: boolean; streaming?: boolean; send?: (text: string) => void } = {}) =>
  renderHook(
    ({ enabled, streaming, send }: { enabled: boolean; streaming: boolean; send: (text: string) => void }) =>
      usePlanDrafts({ enabled, streaming, send }),
    {
      initialProps: {
        enabled: input.enabled ?? true,
        streaming: input.streaming ?? false,
        send: input.send ?? vi.fn(),
      },
    },
  );

beforeEach(() => {
  clientMock.data.mockReset();
});

describe("usePlanDrafts", () => {
  it("没有草稿就不出卡", async () => {
    mockData([]);
    const { result } = render();
    await waitFor(() => expect(clientMock.data).toHaveBeenCalled());
    expect(result.current).toBeUndefined();
  });

  it("两份草稿就两张卡", async () => {
    mockData([ROUTE, NOW]);
    const { result } = render();
    await waitFor(() => expect(result.current?.cards).toHaveLength(2));
    expect(result.current?.cards.map((card) => card.slug)).toEqual(["sisper", "now-course"]);
  });

  it.each([
    ["route", ROUTE],
    ["now", PROBABILITY_NOW],
    ["shelf", OS_SHELF],
  ])("按路线（草稿原来是 %s）：直接写库，成功后重读", async (_label, draft) => {
    mockData([draft]);
    const send = vi.fn();
    const { result } = render({ send });
    await waitFor(() => expect(result.current?.cards).toHaveLength(1));

    await act(async () => {
      result.current?.onAccept(draft.slug, "route");
      await Promise.resolve();
    });

    expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "plan.draftAccept", slug: draft.slug }));
    expect(send).not.toHaveBeenCalled();
    const draftsCalls = clientMock.data.mock.calls.filter(([request]) => request.kind === "plan.drafts");
    expect(draftsCalls.length).toBeGreaterThanOrEqual(2);
  });

  it("现在就学：交给学根，带 plan-accept 标记", async () => {
    mockData([ROUTE]);
    const send = vi.fn();
    const { result } = render({ send });
    await waitFor(() => expect(result.current?.cards).toHaveLength(1));

    await act(async () => {
      result.current?.onAccept("sisper", "now");
      await Promise.resolve();
    });

    expect(send).toHaveBeenCalledTimes(1);
    const text = send.mock.calls[0]?.[0] as string;
    expect(text.endsWith("⟦xuegen:plan-accept|sisper|计算理论导引（Sipser）⟧")).toBe(true);
    expect(clientMock.data.mock.calls.some(([request]) => request.kind === "plan.draftAccept")).toBe(false);
  });

  it("草稿是路线，选现在就学：照旧发带 plan-accept 标记的话，不调 plan.draftAccept", async () => {
    mockData([ROUTE]);
    const send = vi.fn();
    const { result } = render({ send });
    await waitFor(() => expect(result.current?.cards).toHaveLength(1));

    await act(async () => {
      result.current?.onAccept("sisper", "now");
      await Promise.resolve();
    });

    expect(send).toHaveBeenCalledTimes(1);
    const text = send.mock.calls[0]?.[0] as string;
    expect(text.endsWith("⟦xuegen:plan-accept|sisper|计算理论导引（Sipser）⟧")).toBe(true);
    expect(clientMock.data.mock.calls.some(([request]) => request.kind === "plan.draftAccept")).toBe(false);
  });

  it("按路线写库失败：卡上出「没改成：…」，不发消息", async () => {
    mockData([PROBABILITY_NOW]);
    clientMock.data.mockImplementation((request: { kind: string }) =>
      request.kind === "plan.drafts"
        ? Promise.resolve({ ok: true, data: [PROBABILITY_NOW] })
        : Promise.resolve({ ok: false, code: "unknown", error: "撞课了" }),
    );
    const send = vi.fn();
    const { result } = render({ send });
    await waitFor(() => expect(result.current?.cards).toHaveLength(1));

    await act(async () => {
      result.current?.onAccept(PROBABILITY_NOW.slug, "route");
      await Promise.resolve();
    });

    expect(result.current?.error).toEqual({ slug: PROBABILITY_NOW.slug, message: "没改成：撞课了" });
    expect(send).not.toHaveBeenCalled();
    expect(result.current?.busy).toBeNull();
  });

  it("不要了就丢草稿", async () => {
    mockData([ROUTE]);
    const { result } = render();
    await waitFor(() => expect(result.current?.cards).toHaveLength(1));

    await act(async () => {
      result.current?.onDrop("sisper");
      await Promise.resolve();
    });

    expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "plan.draftDrop", slug: "sisper" }));
  });

  it("enabled 为 false 时不出卡", async () => {
    mockData([ROUTE]);
    const { result } = render({ enabled: false });
    await waitFor(() => expect(clientMock.data).toHaveBeenCalled());
    expect(result.current).toBeUndefined();
  });
});
