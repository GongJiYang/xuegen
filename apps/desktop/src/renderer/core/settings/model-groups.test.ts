import { describe, expect, it } from "vitest";
import { groupModels } from "./model-groups.js";

const MODELS = [
  { provider: "deepseek", id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash" },
  { provider: "deepseek", id: "deepseek-v4-pro", name: "DeepSeek V4 Pro" },
  { provider: "minimax", id: "MiniMax-M4", name: "MiniMax M4（积分）" },
  { provider: "opendesign", id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash（OpenDesign）" },
  { provider: "opendesign", id: "deepseek-v4.1-flash-eco", name: "DeepSeek V4.1 Flash Eco（OpenDesign）" },
];

describe("groupModels", () => {
  it("puts the current model's provider first and strips source suffixes", () => {
    expect(groupModels(MODELS, { provider: "opendesign" })).toEqual([
      {
        provider: "opendesign",
        label: "OpenDesign",
        models: [
          { provider: "opendesign", id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash" },
          { provider: "opendesign", id: "deepseek-v4.1-flash-eco", name: "DeepSeek V4.1 Flash Eco" },
        ],
      },
      {
        provider: "deepseek",
        label: "DeepSeek 官方",
        models: [
          { provider: "deepseek", id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash" },
          { provider: "deepseek", id: "deepseek-v4-pro", name: "DeepSeek V4 Pro" },
        ],
      },
      {
        provider: "minimax",
        label: "MiniMax",
        models: [{ provider: "minimax", id: "MiniMax-M4", name: "MiniMax M4（积分）" }],
      },
    ]);
  });

  it("keeps first-appearance order when there is no current model", () => {
    expect(groupModels(MODELS, null).map((group) => group.provider)).toEqual([
      "deepseek",
      "minimax",
      "opendesign",
    ]);
  });

  it("uses the raw id as the label for an unknown provider", () => {
    const groups = groupModels(
      [{ provider: "foo", id: "bar", name: "Bar (foo)" }],
      null,
    );
    expect(groups).toEqual([
      { provider: "foo", label: "foo", models: [{ provider: "foo", id: "bar", name: "Bar" }] },
    ]);
  });
});
