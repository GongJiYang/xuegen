import { describe, expect, it } from "vitest";
import { lessonAskedFrom, LESSON_ASKED_CUSTOM_TYPE } from "./lesson-asked.js";

describe("lessonAskedFrom", () => {
  const valid = {
    type: "custom",
    customType: LESSON_ASKED_CUSTOM_TYPE,
    data: { entryId: "entry-1", cardN: 2 },
  };

  it("reads a well-formed session line", () => {
    expect(LESSON_ASKED_CUSTOM_TYPE).toBe("xuegen.lesson-asked");
    expect(lessonAskedFrom(valid)).toEqual({ entryId: "entry-1", cardN: 2 });
  });

  it("carries a non-blank askId and leaves the field off when missing or bad", () => {
    const withAskId = { ...valid, data: { entryId: "entry-1", askId: "user-1", cardN: 2 } };
    expect(lessonAskedFrom(withAskId)).toEqual({ entryId: "entry-1", askId: "user-1", cardN: 2 });
    for (const askId of [undefined, "", "   ", 7, null]) {
      const line = { ...valid, data: { entryId: "entry-1", ...(askId === undefined ? {} : { askId }), cardN: 2 } };
      expect(lessonAskedFrom(line), JSON.stringify(askId)).toEqual({ entryId: "entry-1", cardN: 2 });
    }
  });

  it("accepts an entry without cardN when it carries a non-blank askId", () => {
    const noCard = { ...valid, data: { entryId: "entry-1", askId: "user-1" } };
    expect(lessonAskedFrom(noCard)).toEqual({ entryId: "entry-1", askId: "user-1" });
    for (const askId of [undefined, "", "   ", 7, null]) {
      const line = { ...valid, data: { entryId: "entry-1", ...(askId === undefined ? {} : { askId }) } };
      expect(lessonAskedFrom(line), JSON.stringify(askId)).toBeNull();
    }
  });

  it("returns null for malformed lines or bad data", () => {
    const invalid: unknown[] = [
      null,
      undefined,
      "x",
      [],
      {},
      { ...valid, type: "message" },
      { ...valid, customType: "xuegen.other" },
      { ...valid, data: null },
      { ...valid, data: [] },
      { ...valid, data: { entryId: "", cardN: 1 } },
      { ...valid, data: { entryId: "   ", cardN: 1 } },
      { ...valid, data: { entryId: 7, cardN: 1 } },
      { ...valid, data: { entryId: "e", cardN: 0 } },
      { ...valid, data: { entryId: "e", cardN: -1 } },
      { ...valid, data: { entryId: "e", cardN: 1.5 } },
      { ...valid, data: { entryId: "e", cardN: "1" } },
      { ...valid, data: { entryId: "e" } },
      { ...valid, data: { entryId: "e", askId: "user-1", cardN: 0 } },
      { ...valid, data: { entryId: "e", askId: "user-1", cardN: 1.5 } },
      { ...valid, data: { entryId: "e", askId: "user-1", cardN: "1" } },
      { ...valid, data: { entryId: "e", askId: "user-1", cardN: null } },
    ];
    for (const value of invalid) expect(lessonAskedFrom(value), JSON.stringify(value)).toBeNull();
  });
});
