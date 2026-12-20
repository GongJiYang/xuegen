import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ requestExercise: vi.fn() }));

vi.mock("../exercise/request.js", () => ({ requestExercise: h.requestExercise }));

import { useCardChecks } from "./use-card-checks.js";

describe("useCardChecks", () => {
  beforeEach(() => {
    h.requestExercise.mockReset();
  });

  it("没有记录时 get 返回 idle 空状态且不写入", () => {
    const { result } = renderHook(() => useCardChecks("s1"));
    expect(result.current.get(1, "题干")).toEqual({
      n: 1,
      question: "题干",
      draft: "",
      answer: null,
      status: "idle",
      feedback: null,
      hints: [],
      hinting: false,
      reported: false,
    });
    expect(result.current.takeReport()).toBeNull();
  });

  it("写草稿后提交，进入 grading，再按回复变成对并带反馈", async () => {
    h.requestExercise.mockResolvedValue({
      type: "exercise-reply",
      requestId: "x",
      ok: true,
      verdict: "right",
      text: "很好",
    });
    const { result } = renderHook(() => useCardChecks("s1"));
    act(() => result.current.setDraft(1, "题干", "  答案  "));
    act(() => result.current.submit(1, "题干"));
    expect(result.current.get(1, "题干").status).toBe("grading");
    expect(result.current.get(1, "题干").answer).toBe("答案");
    expect(h.requestExercise).toHaveBeenCalledWith({ kind: "grade", question: "题干", answer: "答案" });
    await waitFor(() => expect(result.current.get(1, "题干").status).toBe("right"));
    expect(result.current.get(1, "题干").feedback).toBe("很好");
  });

  it("空草稿和正在 grading 时提交都不发请求", () => {
    h.requestExercise.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useCardChecks("s1"));
    act(() => result.current.submit(1, "题干"));
    expect(h.requestExercise).not.toHaveBeenCalled();
    act(() => result.current.setDraft(1, "题干", "答案"));
    act(() => {
      result.current.submit(1, "题干");
      result.current.submit(1, "题干");
    });
    expect(h.requestExercise).toHaveBeenCalledTimes(1);
  });

  it("没有 verdict 当部分对，失败后可以再交，prior 带已用提示", async () => {
    h.requestExercise.mockResolvedValueOnce({
      type: "exercise-reply",
      requestId: "x",
      ok: true,
      text: "提示一",
    });
    const { result } = renderHook(() => useCardChecks("s1"));
    act(() => result.current.hint(1, "题干"));
    await waitFor(() => expect(result.current.get(1, "题干").hints).toEqual(["提示一"]));
    h.requestExercise.mockResolvedValueOnce({
      type: "exercise-reply",
      requestId: "x",
      ok: false,
      error: "超时",
    });
    act(() => result.current.setDraft(1, "题干", "答案"));
    act(() => result.current.submit(1, "题干"));
    await waitFor(() => expect(result.current.get(1, "题干").status).toBe("failed"));
    expect(result.current.get(1, "题干").feedback).toBe("超时");
    h.requestExercise.mockResolvedValueOnce({
      type: "exercise-reply",
      requestId: "x",
      ok: true,
      text: "还差一点",
    });
    act(() => result.current.submit(1, "题干"));
    await waitFor(() => expect(result.current.get(1, "题干").status).toBe("partial"));
    expect(h.requestExercise).toHaveBeenLastCalledWith({
      kind: "grade",
      question: "题干",
      answer: "答案",
      prior: "提示：提示一",
    });
  });

  it("提示期间不重发，失败忽略", async () => {
    h.requestExercise.mockReturnValueOnce(new Promise(() => {}));
    const { result } = renderHook(() => useCardChecks("s1"));
    act(() => result.current.hint(1, "题干"));
    act(() => result.current.hint(1, "题干"));
    expect(h.requestExercise).toHaveBeenCalledTimes(1);
    expect(result.current.get(1, "题干").hinting).toBe(true);
  });

  it("提示失败后 hinting 恢复，不写提示", async () => {
    h.requestExercise.mockResolvedValue({ type: "exercise-reply", requestId: "x", ok: false, error: "坏了" });
    const { result } = renderHook(() => useCardChecks("s1"));
    act(() => result.current.setDraft(1, "题干", "草稿"));
    act(() => result.current.hint(1, "题干"));
    await waitFor(() => expect(result.current.get(1, "题干").hinting).toBe(false));
    expect(result.current.get(1, "题干").hints).toEqual([]);
    expect(h.requestExercise).toHaveBeenCalledWith({ kind: "hint", question: "题干", answer: "草稿" });
  });

  it("跳过标记为 skipped，takeReport 只报告一次", async () => {
    h.requestExercise.mockResolvedValue({
      type: "exercise-reply",
      requestId: "x",
      ok: true,
      verdict: "wrong",
      text: "再想想",
    });
    const { result } = renderHook(() => useCardChecks("s1"));
    act(() => result.current.setDraft(1, "第一题", "错答案"));
    act(() => result.current.submit(1, "第一题"));
    await waitFor(() => expect(result.current.get(1, "第一题").status).toBe("wrong"));
    act(() => result.current.skip(2, "第二题"));
    let report: string | null = null;
    act(() => {
      report = result.current.takeReport();
    });
    expect(report).toContain("第 1 张：第一题");
    expect(report).toContain("批改：没对。再想想");
    expect(report).toContain("第 2 张：第二题\n    跳过了");
    expect(result.current.get(1, "第一题").reported).toBe(true);
    expect(result.current.get(2, "第二题").reported).toBe(true);
    expect(result.current.takeReport()).toBeNull();
  });

  it("会话变了就清空", () => {
    const { result, rerender } = renderHook(({ key }: { key: string }) => useCardChecks(key), {
      initialProps: { key: "s1" },
    });
    act(() => result.current.setDraft(1, "题干", "写了一半"));
    act(() => result.current.skip(2, "第二题"));
    expect(result.current.get(1, "题干").draft).toBe("写了一半");
    rerender({ key: "s2" });
    expect(result.current.get(1, "题干").draft).toBe("");
    expect(result.current.get(2, "第二题").status).toBe("idle");
  });
});
