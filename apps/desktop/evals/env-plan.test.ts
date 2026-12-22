import { describe, expect, it } from "vitest";
import { envsToCreate } from "./env-plan.js";

describe("envsToCreate", () => {
  it("不点名场景时两个环境都建", () => {
    expect(envsToCreate([])).toEqual(["core-flows", "learning-settings"]);
  });

  it("all 时两个环境都建", () => {
    expect(envsToCreate(["all"])).toEqual(["core-flows", "learning-settings"]);
  });

  it("只点名 learning-settings 时不建第一个环境", () => {
    expect(envsToCreate(["learning-settings"])).toEqual(["learning-settings"]);
  });

  it("没点名 learning-settings 时不建第二个环境", () => {
    expect(envsToCreate(["open-lesson"])).toEqual(["core-flows"]);
    expect(envsToCreate(["close-lesson", "grade"])).toEqual(["core-flows"]);
  });

  it("点名普通场景和 learning-settings 时两个都建", () => {
    expect(envsToCreate(["open-lesson", "learning-settings"])).toEqual([
      "core-flows",
      "learning-settings",
    ]);
  });
});
