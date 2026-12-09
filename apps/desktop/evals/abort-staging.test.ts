import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { abortLeftoverStaging, type EvalEnv } from "./harness.js";

function envAt(workspace: string): EvalEnv {
  return { root: workspace, home: workspace, vault: workspace, workspace, today: "2026-12-09" };
}

describe("abortLeftoverStaging", () => {
  const roots: string[] = [];

  afterEach(() => {
    for (const root of roots.splice(0)) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  function tempWorkspace(): string {
    const workspace = mkdtempSync(join(tmpdir(), "xg-abort-"));
    roots.push(workspace);
    return workspace;
  }

  it("只 abort 没有 committed 的暂存目录，返回个数", () => {
    const workspace = tempWorkspace();
    mkdirSync(join(workspace, ".close", "uncommitted"), { recursive: true });
    mkdirSync(join(workspace, ".close", "committed"), { recursive: true });
    writeFileSync(join(workspace, ".close", "committed", "committed"), "");
    const aborted: string[] = [];

    const count = abortLeftoverStaging(envAt(workspace), (staging) => {
      aborted.push(staging);
    });

    expect(count).toBe(1);
    expect(aborted).toEqual([join(workspace, ".close", "uncommitted")]);
  });

  it("没有 .close 目录时跳过、不调用 runner", () => {
    const workspace = tempWorkspace();

    const count = abortLeftoverStaging(envAt(workspace), () => {
      throw new Error("不应调用 abort");
    });

    expect(count).toBe(0);
  });
});
