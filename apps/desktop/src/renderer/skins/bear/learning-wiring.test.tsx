import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { lessonCanvasEntry } from "../../core/lesson-views/registry.js";
import { LearningContext } from "../../core/settings/learning-context.js";
import { Thread } from "./slots.js";

const h = vi.hoisted(() => ({
  requestLessonCall: vi.fn((_request: unknown, _timeout?: number) => new Promise(() => undefined)),
}));

vi.mock("../../core/lesson-article/request.js", () => ({
  requestLessonCall: h.requestLessonCall,
}));
vi.mock("./canvas-view.js", () => ({ CanvasView: () => null }));

beforeEach(() => {
  lessonCanvasEntry.on = true;
});

afterEach(() => {
  lessonCanvasEntry.on = false;
  cleanup();
});

function cardView(): LessonCardView {
  return { n: 1, title: "第 1 张", covers: [], paragraphs: ["正文"], terms: [] };
}

function messagesOf(): ChatMessage[] {
  const call: ToolCallView = {
    toolCallId: "t1",
    toolName: "lesson_card",
    argsSummary: "",
    status: "success",
    card: cardView(),
  };
  return [{ id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: [call] }];
}

function renderThread(learning: Record<string, boolean>, send: ReturnType<typeof vi.fn>): void {
  render(
    <LearningContext.Provider value={{ settings: learning, set: vi.fn(), clear: vi.fn() }}>
      <AskContext.Provider value={{ messages: [], answer: vi.fn(), send }}>
        <Thread
          termReader={null}
          header={null}
          older={null}
          messages={messagesOf()}
          thinking={false}
          noModels={false}
          modelsReason={null}
          intro={null}
          systemNotes={[]}
          activity={null}
          pin={null}
          renderMessage={() => null}
        />
      </AskContext.Provider>
    </LearningContext.Provider>,
  );
}

describe("Bear Thread — 学习设定接到 useArticle", () => {
  it("ahead / review 关着：不自动发下一张、不发审核请求", () => {
    h.requestLessonCall.mockClear();
    const send = vi.fn();
    renderThread({ ahead: false, review: false }, send);
    expect(send).not.toHaveBeenCalled();
    expect(h.requestLessonCall).not.toHaveBeenCalled();
  });

  it("默认（开着）：自动预写下一张并发审核请求", () => {
    h.requestLessonCall.mockClear();
    const send = vi.fn();
    renderThread({}, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
    expect(h.requestLessonCall).toHaveBeenCalledTimes(1);
    expect(h.requestLessonCall.mock.calls[0]?.[0]).toEqual({ kind: "review", toolCallId: "t1" });
  });

  it("没有模型时不自动预写下一张，恢复后补发一次", () => {
    const send = vi.fn();
    function Scene({ noModels }: { noModels: boolean }) {
      return (
        <LearningContext.Provider value={{ settings: {}, set: vi.fn(), clear: vi.fn() }}>
          <AskContext.Provider value={{ messages: [], answer: vi.fn(), send }}>
            <Thread
              termReader={null}
              header={null}
              older={null}
              messages={messagesOf()}
              thinking={false}
              noModels={noModels}
              modelsReason={null}
              intro={null}
              systemNotes={[]}
              activity={null}
              pin={null}
              renderMessage={() => null}
            />
          </AskContext.Provider>
        </LearningContext.Provider>
      );
    }
    const { rerender } = render(<Scene noModels />);
    expect(send).not.toHaveBeenCalled();
    rerender(<Scene noModels={false} />);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
  });
});
