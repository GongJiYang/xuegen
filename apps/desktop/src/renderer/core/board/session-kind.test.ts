import { describe, expect, it } from "vitest";
import { strings } from "../strings.js";
import { askStrings } from "../domain/ask-strings.js";
import { bookStrings } from "../shelf-book/strings.js";
import { sessionKind } from "./session-kind.js";

describe("sessionKind", () => {
  it("uses the book's short name as the title and its placeholder", () => {
    expect(sessionKind({ book: { short: "小王子" }, domain: null, courseTitle: null })).toEqual({
      title: "小王子",
      placeholder: bookStrings.placeholder("小王子"),
      kind: "book",
    });
  });

  it("prefers the book over a domain and a course", () => {
    const kind = sessionKind({
      book: { short: "小王子" },
      domain: { title: "离散" },
      courseTitle: "离散数学",
    });
    expect(kind.kind).toBe("book");
    expect(kind.title).toBe("小王子");
  });

  it("titles a domain session with the tab title and asks its placeholder", () => {
    expect(sessionKind({ book: null, domain: { title: "离散" }, courseTitle: "离散数学" })).toEqual({
      title: strings.domain.tabTitle("离散"),
      placeholder: askStrings.placeholder("离散"),
      kind: "domain",
    });
  });

  it("uses the course title with no placeholder for a course session", () => {
    expect(sessionKind({ book: null, domain: null, courseTitle: "离散数学" })).toEqual({
      title: "离散数学",
      placeholder: undefined,
      kind: "course",
    });
  });

  it("has no title when nothing is open", () => {
    expect(sessionKind({ book: null, domain: null, courseTitle: null })).toEqual({
      title: null,
      placeholder: undefined,
      kind: "other",
    });
  });
});
