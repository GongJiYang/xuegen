// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import { createLessonCardExtension } from "./lesson-card-tool.js";

interface Params {
  n: number;
  total?: number;
  title: string;
  section?: string;
  pages?: { from: number; to: number };
  covers: string[];
  paragraphs: string[];
  check?: string;
  terms: string[];
}

interface CapturedTool {
  name: string;
  label: string;
  description: string;
  parameters: { properties?: Record<string, { description?: string }> };
  execute(toolCallId: string, params: Params): Promise<AgentToolResult<undefined>>;
}

async function tool(): Promise<CapturedTool> {
  let captured: CapturedTool | null = null;
  const factory = createLessonCardExtension();
  await factory({
    registerTool(definition: unknown) {
      captured = definition as CapturedTool;
    },
    on() {
      return () => {};
    },
  } as unknown as Parameters<typeof factory>[0]);
  if (captured === null) throw new Error("lesson_card was not registered");
  return captured;
}

const valid: Params = {
  n: 2,
  title: "函数的复合",
  section: "§5.1",
  pages: { from: 12, to: 15 },
  covers: ["5.1 复合的定义"],
  paragraphs: ["先讲定义。", "再看例子。"],
  check: "求 $f(g(1))$。",
  terms: ["复合"],
};

describe("lesson_card — registration", () => {
  it("注册为学习卡工具，描述说明只在文章式上课时用", async () => {
    const registered = await tool();
    expect(registered.name).toBe("lesson_card");
    expect(registered.label).toBe("学习卡");
    expect(registered.description).toContain("文章式上课时交出一张学习卡");
    expect(registered.description).toContain("只有开课消息里写明「文章式」时才用");
    expect(registered.description.endsWith("total 写今天按讲课清单计划的总张数。")).toBe(true);
    expect(registered.parameters.properties?.total?.description).toBe(
      "今天计划一共几张卡（每张都写同一个数），1–60（可选）",
    );
  });
});

describe("lesson_card — execute", () => {
  it("合法参数：返回一张卡已交给界面，不结束这一轮", async () => {
    const result = await (await tool()).execute("1", valid);
    expect(result.terminate).toBeUndefined();
    expect(result.details).toBeUndefined();
    const text = result.content[0]?.type === "text" ? result.content[0].text : "";
    expect(text).toBe("第 2 张学习卡已交给界面。");
  });

  it("total 带合法的总张数时照常交卡", async () => {
    const result = await (await tool()).execute("6", { ...valid, total: 11 });
    expect(result.terminate).toBeUndefined();
    const text = result.content[0]?.type === "text" ? result.content[0].text : "";
    expect(text).toBe("第 2 张学习卡已交给界面。");
  });

  it("同一轮可以交多张卡（结果不 terminate）", async () => {
    const registered = await tool();
    const first = await registered.execute("1", valid);
    const second = await registered.execute("2", { ...valid, n: 3, title: "反函数" });
    expect(first.terminate).toBeUndefined();
    expect(second.terminate).toBeUndefined();
    const text = second.content[0]?.type === "text" ? second.content[0].text : "";
    expect(text).toBe("第 3 张学习卡已交给界面。");
  });

  it("n 不在 1..60 时抛中文错", async () => {
    await expect((await tool()).execute("3", { ...valid, n: 61 })).rejects.toThrow(
      "lesson_card 要 n（1–60）、title 和至少一段正文 paragraphs。",
    );
  });

  it("标题为空时抛中文错", async () => {
    await expect((await tool()).execute("4", { ...valid, title: "  " })).rejects.toThrow(
      "lesson_card 要 n（1–60）、title 和至少一段正文 paragraphs。",
    );
  });

  it("没有正文段落时抛中文错", async () => {
    await expect((await tool()).execute("5", { ...valid, paragraphs: ["  "] })).rejects.toThrow(
      "lesson_card 要 n（1–60）、title 和至少一段正文 paragraphs。",
    );
  });
});
