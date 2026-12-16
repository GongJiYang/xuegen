import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pickReviewModel, readReviewModel, type ReviewModelCandidate } from "./lesson-review-model.js";

const available: ReviewModelCandidate[] = [
  { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek Chat" },
  { provider: "openai", id: "gpt-5", name: "GPT-5" },
  { provider: "anthropic", id: "claude-haiku-4-5", name: "Claude Haiku 4.5" },
];

describe("pickReviewModel", () => {
  it("prefers the configured review model when it is available", () => {
    const picked = pickReviewModel(
      available,
      { provider: "deepseek", id: "deepseek-chat" },
      {
        provider: "openai",
        id: "gpt-5",
      },
    );
    expect(picked).toEqual({ provider: "openai", id: "gpt-5", same: false });
  });

  it("falls back to the first Haiku model matching id case-insensitively", () => {
    const models: ReviewModelCandidate[] = [
      { provider: "a", id: "x", name: "Other" },
      { provider: "b", id: "HAIKU-like", name: "B" },
      { provider: "c", id: "haiku-2", name: "C" },
    ];
    expect(pickReviewModel(models, { provider: "a", id: "x" }, null)).toEqual({
      provider: "b",
      id: "HAIKU-like",
      same: false,
    });
    expect(pickReviewModel([{ provider: "a", id: "x", name: "Small Haiku" }], undefined, null)).toEqual({
      provider: "a",
      id: "x",
      same: false,
    });
  });

  it("falls back to a different provider or id prefix", () => {
    const models: ReviewModelCandidate[] = [
      { provider: "deepseek", id: "deepseek-chat" },
      { provider: "deepseek", id: "deepseek-reasoner" },
      { provider: "openai", id: "gpt-5" },
    ];
    expect(pickReviewModel(models, { provider: "deepseek", id: "deepseek-chat" }, null)).toEqual({
      provider: "openai",
      id: "gpt-5",
      same: false,
    });
    expect(
      pickReviewModel(
        [
          { provider: "p", id: "deepseek-chat" },
          { provider: "p", id: "deepseek-reasoner" },
        ],
        { provider: "p", id: "deepseek-chat" },
        null,
      ),
    ).toEqual({ provider: "p", id: "deepseek-chat", same: true });
  });

  it("different prefix within the same provider counts as different", () => {
    const models: ReviewModelCandidate[] = [
      { provider: "p", id: "deepseek-chat" },
      { provider: "p", id: "glm-5" },
    ];
    expect(pickReviewModel(models, { provider: "p", id: "deepseek-chat" }, null)).toEqual({
      provider: "p",
      id: "glm-5",
      same: false,
    });
  });

  it("returns the current model with same true when nothing else fits", () => {
    const models: ReviewModelCandidate[] = [{ provider: "p", id: "deepseek-chat" }];
    expect(pickReviewModel(models, { provider: "p", id: "deepseek-chat" }, null)).toEqual({
      provider: "p",
      id: "deepseek-chat",
      same: true,
    });
  });

  it("returns null when there is no current model and no usable candidate", () => {
    expect(pickReviewModel([], undefined, null)).toBeNull();
    expect(pickReviewModel([{ provider: "p", id: "m" }], undefined, null)).toBeNull();
  });
});

describe("readReviewModel", () => {
  function withHome(content: string | null): string {
    const home = mkdtempSync(join(tmpdir(), "xuegen-review-model-"));
    if (content !== null) writeFileSync(join(home, "lesson.json"), content, "utf8");
    return home;
  }

  it("reads reviewModel provider and id", () => {
    const home = withHome(JSON.stringify({ reviewModel: { provider: "p", id: "m" }, other: 1 }));
    try {
      expect(readReviewModel(home)).toEqual({ provider: "p", id: "m" });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("returns null when the file is missing or malformed", () => {
    const cases: (string | null)[] = [
      null,
      "not json",
      "null",
      "[]",
      JSON.stringify({}),
      JSON.stringify({ reviewModel: null }),
      JSON.stringify({ reviewModel: { provider: "", id: "m" } }),
      JSON.stringify({ reviewModel: { provider: "p", id: 3 } }),
    ];
    for (const content of cases) {
      const home = withHome(content);
      try {
        expect(readReviewModel(home), String(content)).toBeNull();
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    }
  });
});
