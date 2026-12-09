import { describe, expect, it } from "vitest";
import { askFromArgs } from "./ask.js";

describe("askFromArgs", () => {
  it("收下一个问题和 2–4 个选项", () => {
    const view = askFromArgs({
      question: "这门课要不要删掉？",
      why: "删了要重建排期",
      options: [
        { label: "删除", detail: "连记录一起删", recommended: true },
        { label: "保留" },
      ],
    });
    expect(view).toEqual({
      question: "这门课要不要删掉？",
      why: "删了要重建排期",
      options: [
        { label: "删除", detail: "连记录一起删", recommended: true },
        { label: "保留", recommended: false },
      ],
    });
  });

  it("只有 1 个选项时不成立", () => {
    expect(askFromArgs({ question: "选一个", options: [{ label: "A" }] })).toBeNull();
  });

  it("有 5 个选项时不成立", () => {
    const options = ["A", "B", "C", "D", "E"].map((label) => ({ label }));
    expect(askFromArgs({ question: "选一个", options })).toBeNull();
  });

  it("label 为空时不成立", () => {
    expect(
      askFromArgs({ question: "选一个", options: [{ label: "  " }, { label: "B" }] }),
    ).toBeNull();
  });

  it("问题为空时不成立", () => {
    expect(askFromArgs({ question: "  ", options: [{ label: "A" }, { label: "B" }] })).toBeNull();
  });

  it("两个 recommended 时全部当 false", () => {
    const view = askFromArgs({
      question: "选一个",
      options: [
        { label: "A", recommended: true },
        { label: "B", recommended: true },
      ],
    });
    expect(view?.options.map((option) => option.recommended)).toEqual([false, false]);
  });

  it("超长文字按上限截断并加省略号", () => {
    const view = askFromArgs({
      question: "问".repeat(130),
      why: "因".repeat(130),
      options: [
        { label: "标".repeat(50), detail: "细".repeat(90) },
        { label: "B" },
      ],
    });
    expect(view?.question).toBe(`${"问".repeat(120)}…`);
    expect(view?.why).toBe(`${"因".repeat(120)}…`);
    expect(view?.options[0]?.label).toBe(`${"标".repeat(40)}…`);
    expect(view?.options[0]?.detail).toBe(`${"细".repeat(80)}…`);
  });

  it("非字符串的 detail / why 与非法 recommended 被忽略", () => {
    const view = askFromArgs({
      question: "选一个",
      why: 3,
      options: [
        { label: "A", detail: 7, recommended: "yes" },
        { label: "B" },
      ],
    });
    expect(view).toEqual({
      question: "选一个",
      options: [{ label: "A", recommended: false }, { label: "B", recommended: false }],
    });
  });

  it("参数不是对象或没有 options 时不成立", () => {
    expect(askFromArgs(null)).toBeNull();
    expect(askFromArgs({ question: "选一个" })).toBeNull();
    expect(askFromArgs("ask")).toBeNull();
  });
});
