import { describe, expect, it } from "vitest";
import { pickSubjectHomeCanvas, type HomeCanvasCandidate } from "./canvas-home.js";

function item(id: string, over: Partial<HomeCanvasCandidate> = {}): HomeCanvasCandidate {
  return {
    id,
    subject: "discrete",
    created: "2026-01-01T00:00:00.000Z",
    home: true,
    ...over,
  };
}

describe("pickSubjectHomeCanvas", () => {
  it("取 created 最早的那张，created 一样按 id；坏文件和其他科不参与", () => {
    const choices = [
      item("late", { created: "2026-02-01T00:00:00.000Z" }),
      item("tie-b", { created: "2026-01-01T00:00:00.000Z" }),
      item("tie-a", { created: "2026-01-01T00:00:00.000Z" }),
      item("broken", { created: "2025-01-01T00:00:00.000Z", broken: true }),
      item("other", { subject: "ctm", created: "2024-01-01T00:00:00.000Z" }),
    ];
    expect(pickSubjectHomeCanvas(choices, "discrete")?.id).toBe("tie-a");
  });

  it("没有这一科的科目画布时给 null", () => {
    expect(
      pickSubjectHomeCanvas([{ id: "own", subject: "discrete", created: "2026-01-01T00:00:00.000Z" }], "discrete"),
    ).toBeNull();
    expect(pickSubjectHomeCanvas([], "discrete")).toBeNull();
  });
});
