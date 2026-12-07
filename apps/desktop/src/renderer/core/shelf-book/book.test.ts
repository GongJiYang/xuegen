import { describe, expect, it } from "vitest";
import { withActionMarker, splitActionMarker } from "../chat/action-marker.js";
import { bookQuestion } from "./book.js";
import { bookStrings } from "./strings.js";

/** A 书的会话 first message, exactly as `useBookSession.send` builds it. */
function askMessage(slug: string, short: string, question: string): string {
  return withActionMarker(`${bookStrings.ask(short, slug)}${question}`, "book", { slug, title: short });
}

describe("bookQuestion", () => {
  it("reads the user's own words back out of a 书的会话 question body", () => {
    const body = splitActionMarker(askMessage("algorithms", "算法", "这本书第 1 节讲什么？")).body;
    expect(bookQuestion(body, "algorithms", "算法")).toBe("这本书第 1 节讲什么？");
  });

  it("is null for body text that is not a wrapped 书的会话 question", () => {
    expect(bookQuestion("打开这本书", "algorithms", "算法")).toBeNull();
  });

  it("is null without a slug", () => {
    const body = splitActionMarker(askMessage("algorithms", "算法", "这本书第 1 节讲什么？")).body;
    expect(bookQuestion(body, null, "算法")).toBeNull();
  });

  it("is null without a short name", () => {
    const body = splitActionMarker(askMessage("algorithms", "算法", "这本书第 1 节讲什么？")).body;
    expect(bookQuestion(body, "algorithms", null)).toBeNull();
  });
});
