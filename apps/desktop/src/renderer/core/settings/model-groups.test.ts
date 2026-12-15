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
        down: false,
        models: [
          { provider: "opendesign", id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash" },
          { provider: "opendesign", id: "deepseek-v4.1-flash-eco", name: "DeepSeek V4.1 Flash Eco" },
        ],
      },
      {
        provider: "deepseek",
        label: "DeepSeek 官方",
        down: false,
        models: [
          { provider: "deepseek", id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash" },
          { provider: "deepseek", id: "deepseek-v4-pro", name: "DeepSeek V4 Pro" },
        ],
      },
      {
        provider: "minimax",
        label: "MiniMax",
        down: false,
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
      { provider: "foo", label: "foo", down: false, models: [{ provider: "foo", id: "bar", name: "Bar" }] },
    ]);
  });

  it("prefers labels from settings over built-in provider names", () => {
    const groups = groupModels(MODELS, { provider: "opendesign" }, { opendesign: "WorkBuddy 网关" });
    expect(groups[0]).toEqual({
      provider: "opendesign",
      label: "WorkBuddy 网关",
      down: false,
      models: [
        { provider: "opendesign", id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash（OpenDesign）" },
        { provider: "opendesign", id: "deepseek-v4.1-flash-eco", name: "DeepSeek V4.1 Flash Eco（OpenDesign）" },
      ],
    });
  });

  it("strips a trailing source suffix using the custom label", () => {
    const groups = groupModels(
      [{ provider: "workbuddy", id: "x", name: "X（WorkBuddy 网关）" }],
      null,
      { workbuddy: "WorkBuddy 网关" },
    );
    expect(groups).toEqual([
      {
        provider: "workbuddy",
        label: "WorkBuddy 网关",
        down: false,
        models: [{ provider: "workbuddy", id: "x", name: "X" }],
      },
    ]);
  });

  it("marks unreachable sources in the label and with down", () => {
    const groups = groupModels(
      MODELS,
      null,
      { opendesign: "WorkBuddy 网关" },
      new Set(["opendesign"]),
    );
    expect(groups.find((group) => group.provider === "opendesign")).toEqual({
      provider: "opendesign",
      label: "WorkBuddy 网关 · 连不上",
      down: true,
      models: [
        { provider: "opendesign", id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash（OpenDesign）" },
        { provider: "opendesign", id: "deepseek-v4.1-flash-eco", name: "DeepSeek V4.1 Flash Eco（OpenDesign）" },
      ],
    });
    expect(groups.find((group) => group.provider === "deepseek")?.down).toBe(false);
  });
});
