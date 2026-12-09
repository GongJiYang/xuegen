// @vitest-environment node
/**
 * `ask_user`（`tools/ask-user-tool.ts`，#196 1/3）。
 *
 * 工具只做两件事：校验参数（与 `shared/ask.ts` 同一套规则），并结束这一轮
 * （`terminate: true`），让模型等用户回答。参数不合法时抛中文错，Pi 会把它变成
 * 失败的工具结果。
 */

import { describe, expect, it } from "vitest";
import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import { createAskUserExtension } from "./ask-user-tool.js";

interface Params {
  question: string;
  why?: string;
  options: Array<{ label: string; detail?: string; recommended?: boolean }>;
}

interface CapturedTool {
  execute(toolCallId: string, params: Params): Promise<AgentToolResult<undefined>>;
}

async function tool(): Promise<CapturedTool> {
  let captured: CapturedTool | null = null;
  const factory = createAskUserExtension();
  // 工厂先 await typebox 再注册，必须 await。
  await factory({
    registerTool(definition: unknown) {
      captured = definition as CapturedTool;
    },
    on() {
      return () => {};
    },
  } as unknown as Parameters<typeof factory>[0]);
  if (captured === null) throw new Error("ask_user was not registered");
  return captured;
}

describe("ask_user — execute", () => {
  it("合法参数：交给用户并结束这一轮", async () => {
    const result = await (await tool()).execute("1", {
      question: "要不要删掉这门课？",
      options: [{ label: "删除", recommended: true }, { label: "保留" }],
    });
    expect(result.terminate).toBe(true);
    expect(result.content[0]?.type).toBe("text");
    const text = result.content[0]?.type === "text" ? result.content[0].text : "";
    expect(text).toContain("已把问题交给用户");
    expect(text).toContain("等用户回答后按回答继续");
  });

  it("问题为空时抛中文错", async () => {
    await expect(
      (await tool()).execute("2", {
        question: "  ",
        options: [{ label: "A" }, { label: "B" }],
      }),
    ).rejects.toThrow("ask_user 要一个问题和 2–4 个选项");
  });

  it("选项不足两个时抛中文错", async () => {
    await expect(
      (await tool()).execute("3", { question: "选一个", options: [{ label: "A" }] }),
    ).rejects.toThrow("ask_user 要一个问题和 2–4 个选项");
  });
});
