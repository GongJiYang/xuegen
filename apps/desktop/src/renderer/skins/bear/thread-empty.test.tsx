/**
 * Bear ThreadEmpty: the empty transcript under the 今日卡 is a 总控 page even
 * though `header` is null since the 12-05 redesign moved the card to
 * `TodayCardContext`. The `today` flag decides which empty line to show.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ThreadEmpty } from "./thread-empty.js";
import type { BookPanelView } from "../../core/shelf-book/book-view.js";
import { strings } from "../../core/strings.js";

afterEach(cleanup);

const BOOK: BookPanelView = {
  slug: "models-mark-manson",
  short: "Models",
  head: "Models · 自己读 · 0 / 26 段",
  groups: [],
  digests: [],
};

describe("Bear ThreadEmpty", () => {
  it("总控页显示今天还没跟总控说话", () => {
    render(<ThreadEmpty book={null} today noModels={false} modelsReason={null} />);
    expect(screen.getByText(strings.control.emptyToday)).toBeTruthy();
    expect(screen.queryByText(strings.chat.empty)).toBeNull();
  });

  it("非总控且有模型时用通用空态文案", () => {
    render(<ThreadEmpty book={null} today={false} noModels={false} modelsReason={null} />);
    expect(screen.getByText(strings.chat.empty)).toBeTruthy();
    expect(screen.queryByText(strings.control.emptyToday)).toBeNull();
  });

  it("非总控且没有可用模型时先提示登录", () => {
    render(
      <ThreadEmpty book={null} today={false} noModels modelsReason={strings.chat.loginHint} />,
    );
    expect(screen.getByText(strings.chat.loginHint)).toBeTruthy();
    expect(screen.queryByText(strings.chat.empty)).toBeNull();
  });

  it("书的会话仍显示书自己的两行", () => {
    render(<ThreadEmpty book={BOOK} today={false} noModels={false} modelsReason={null} />);
    expect(screen.getByText("问《Models》")).toBeTruthy();
    expect(screen.getByText("只按这本书回答，带书内页码。点右边一段，或直接问。")).toBeTruthy();
    expect(screen.queryByText(strings.chat.empty)).toBeNull();
  });
});
