import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import { withActionMarker } from "./action-marker.js";
import { endStrings } from "./end-strings.js";
import {
  closeFinishOrdinal,
  endSeenKey,
  hasSeenEnd,
  markEndSeen,
  readEndSeen,
} from "./end-seen.js";

const KEY = "xuegen.canvas.endSeen";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("end-seen", () => {
  it("records ids in order and keeps only the latest 50", () => {
    for (let index = 0; index < 55; index += 1) markEndSeen(`m${index}`);
    const seen = readEndSeen();
    expect(seen).toHaveLength(50);
    expect(seen[0]).toBe("m5");
    expect(seen[49]).toBe("m54");
    expect(hasSeenEnd("m54")).toBe(true);
    expect(hasSeenEnd("m0")).toBe(false);
  });

  it("ignores broken JSON and non-string entries", () => {
    window.localStorage.setItem(KEY, "{");
    expect(readEndSeen()).toEqual([]);
    window.localStorage.setItem(KEY, JSON.stringify([1, "a", null, "b"]));
    expect(readEndSeen()).toEqual(["a", "b"]);
  });

  it("does not throw when localStorage reads or writes fail", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readEndSeen()).toEqual([]);
    expect(hasSeenEnd("m1")).toBe(false);
    expect(() => markEndSeen("m1")).not.toThrow();
  });
});

describe("end-seen stable keys", () => {
  const body = endStrings.prompt("D5", "2026-12-14-01（下课：D5 · 小结待写）");

  function closeFinish(id: string): ChatMessage {
    return {
      id,
      role: "user",
      markdown: withActionMarker(body, "close-finish", { slug: "ctm", title: "离散" }),
      streaming: false,
      toolCalls: [],
    };
  }

  it("拼记号要会话号、标题和第几次 close-finish，缺一个就不给记号", () => {
    expect(endSeenKey("s1", "标题", 1)).toBe("s1\n标题\n1");
    expect(endSeenKey("s1", "标题", 1)).not.toBe(endSeenKey("s1", "标题", 2));
    expect(endSeenKey("s1", "标题", 1)).not.toBe(endSeenKey("s2", "标题", 1));
    expect(endSeenKey("", "标题", 1)).toBeNull();
    expect(endSeenKey("s1", "", 1)).toBeNull();
    expect(endSeenKey("s1", "标题", 0)).toBeNull();
  });

  it("数这个会话里第几次 close-finish，消息 id 换了不影响", () => {
    const messages: ChatMessage[] = [
      closeFinish("u-old-1"),
      { id: "a1", role: "assistant", markdown: "好", streaming: false, toolCalls: [] },
      closeFinish("u-new-2"),
    ];
    expect(closeFinishOrdinal(messages, 0)).toBe(1);
    expect(closeFinishOrdinal(messages, 2)).toBe(2);
    expect(closeFinishOrdinal(messages, -1)).toBe(3);
  });
});
