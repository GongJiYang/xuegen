/**
 * ask-1207 ①: the three 问法 an empty 问答 session offers, built from the
 * subject's newest concept names.
 */

import { describe, expect, it } from "vitest";
import { askSuggestions } from "./ask-intro.js";

describe("askSuggestions", () => {
  it("asks about the first name, the difference of the next two, and the fourth", () => {
    expect(askSuggestions(["声明性", "CTM：迭代计算", "递归计算", "差异列表"])).toEqual([
      "声明性是什么意思？",
      "迭代计算和递归计算差在哪？",
      "差异列表解决了什么问题？",
    ]);
  });

  it("asks one compound name what its difference is, without a second name", () => {
    expect(
      askSuggestions(["声明性", "迭代计算与递归计算", "差异列表", "抽象机与操作语义"]),
    ).toEqual([
      "声明性是什么意思？",
      "迭代计算与递归计算有什么区别？",
      "抽象机与操作语义解决了什么问题？",
    ]);
  });

  it("asks only the first question when the subject has two names", () => {
    expect(askSuggestions(["声明性", "递归计算"])).toEqual(["声明性是什么意思？"]);
  });

  it("is empty for a subject with no names", () => {
    expect(askSuggestions([])).toEqual([]);
  });

  it("counts a repeated name once", () => {
    expect(askSuggestions(["声明性", "声明性", "递归计算", "差异列表"])).toEqual([
      "声明性是什么意思？",
      "递归计算和差异列表差在哪？",
    ]);
  });
});
