import { afterEach, describe, expect, it } from "vitest";
import type { XuegenBridge } from "@shared/protocol.js";
import { pathForFile } from "./client.js";

const file = new File(["x"], "plan.md");

function withBridge(path: string): void {
  window.xuegen = { pathForFile: () => path } as unknown as XuegenBridge;
}

afterEach(() => {
  Reflect.deleteProperty(window, "xuegen");
});

describe("pathForFile", () => {
  it("有桥时返回文件路径", () => {
    withBridge("/x/plan.md");
    expect(pathForFile(file)).toBe("/x/plan.md");
  });

  it("桥返回空串时给 null", () => {
    withBridge("");
    expect(pathForFile(file)).toBeNull();
  });

  it("没有桥时给 null", () => {
    expect(pathForFile(file)).toBeNull();
  });
});
