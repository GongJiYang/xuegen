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
    ];
    for (const value of invalid) expect(lessonAskedFrom(value), JSON.stringify(value)).toBeNull();
  });
});
