import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ToolCallView } from "@shared/protocol.js";
import { groupCalls } from "../../core/flow/flow-progress.js";
import { TurnSteps } from "./turn-steps.js";

afterEach(cleanup);

function call(toolCallId: string, toolName: string, argsSummary: string): ToolCallView {
  return { toolCallId, toolName, argsSummary, status: "success" };
}

const COURSE_PAGE = call("c1", "read", '{"path":"/v/wiki/courses/discrete-math-epp.md"}');
const COURSE_PAGE_AGAIN = call("c1b", "read", '{"path":"/v/wiki/courses/discrete-math-epp.md"}');
const SHIFT = call("c2", "course_close", '{"action":"shift","slug":"discrete-math-epp"}');
const BOOK = call("c3", "bash", '{"command":"cd /v && pdftotext -f 145 -l 154 raw/books/epp.pdf - | head"}');
const CODE = call("c4", "bash", '{"command":"cd /tmp && python3 -c \\"print(1)\\""}');
const names = { "discrete-math-epp": "离散数学（Epp）" };

function renderSteps() {
  return render(
    <TurnSteps
      groups={groupCalls("course.open", [COURSE_PAGE, COURSE_PAGE_AGAIN, SHIFT, BOOK, CODE], names)}
      renderCall={(item) => <span data-testid="raw">{item.argsSummary}</span>}
    />,
  );
}

describe("TurnSteps", () => {
  it("按步骤显示小标题，讲课中的代码进「讲课中」", () => {
    renderSteps();
    expect(screen.getByText("2 · 顺延排期并取开课信息")).toBeTruthy();
    expect(screen.getByText("6 · 定这节要读的页")).toBeTruthy();
    expect(screen.getByText("讲课中")).toBeTruthy();
  });

  it("重复的行显示 ×2，单次的行不显示计数", () => {
    const { container } = renderSteps();
    const counts = [...container.querySelectorAll(".bear-turn-count")].map((node) => node.textContent?.trim());
    expect(counts).toEqual(["×2"]);
    const code = [...container.querySelectorAll("summary")].find((node) => node.textContent?.includes("跑例子代码"));
    expect(code?.querySelector(".bear-turn-count")).toBeNull();
  });

  it("点开一行后显示这一行的原始调用", async () => {
    const { container } = renderSteps();
    const target = [...container.querySelectorAll("summary")].find((node) =>
      node.textContent?.startsWith("读课程页"),
    );
    if (!target) throw new Error("no course page line");
    await userEvent.click(target);
    const details = target.closest("details");
    expect(details?.querySelectorAll('[data-testid="raw"]')).toHaveLength(2);
  });
});
