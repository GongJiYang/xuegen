// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FindInput } from "./provider.js";
import { SAMPLE_DELAY_MS, pickProvider } from "./provider.js";

const bases: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "xuegen-find-provider-"));
  bases.push(dir);
  return dir;
}

function sampleFile(): string {
  const dir = tempDir();
  const path = join(dir, "sample.json");
  writeFileSync(
    path,
    JSON.stringify({
      auto: "paper",
      article: {
        note: "先看文章",
        items: [
          {
            id: "a1",
            kind: "article",
            title: "A1",
            url: "https://example.com/a1",
            why: "好懂",
            canAdd: true,
          },
          {
            id: "a2",
            kind: "discussion",
            title: "A2",
            url: "https://news.ycombinator.com/item?id=2",
            why: "有讨论",
            canAdd: true,
          },
        ],
      },
      paper: {
        note: "先看论文",
        items: [
          {
            id: "p1",
            kind: "paper",
            title: "P1",
            url: "https://arxiv.org/abs/1234.5678",
            why: "难点在这里",
            canAdd: true,
          },
        ],
      },
    }),
  );
  return path;
}

function input(overrides: Partial<FindInput> = {}): FindInput {
  return {
    title: "闭包",
    body: "正文",
    text: "",
    prefer: "article",
    exclude: [],
    onCanvas: [],
    ...overrides,
  };
}

afterEach(() => {
  vi.useRealTimers();
  delete process.env.XUEGEN_FIND_SAMPLE;
  for (const base of bases.splice(0)) rmSync(base, { recursive: true, force: true });
});

describe("pickProvider", () => {
  it("returns null without the sample env", () => {
    expect(pickProvider({})).toBeNull();
    expect(pickProvider({ XUEGEN_KEY_EXA_API_KEY: "exa-key" })).toBeNull();
  });

  it("uses the sample file by prefer, auto uses the file group, skips exclude and waits 1.2s", async () => {
    vi.useFakeTimers();
    const path = sampleFile();
    const provider = pickProvider({ XUEGEN_FIND_SAMPLE: path });
    expect(provider).not.toBeNull();
    if (provider === null) return;
    const article = provider.find(input({ exclude: ["https://example.com/a1"] }));
    await vi.advanceTimersByTimeAsync(SAMPLE_DELAY_MS);
    const articleOut = await article;
    expect(articleOut.direction).toBe("article");
    expect(articleOut.note).toBe("先看文章");
    expect(articleOut.items).toEqual([
      expect.objectContaining({ id: "a2" }),
    ]);
    const paper = provider.find(input({ prefer: "paper" }));
    await vi.advanceTimersByTimeAsync(SAMPLE_DELAY_MS);
    expect(await paper).toMatchObject({ direction: "paper", note: "先看论文" });
    const auto = provider.find(input({ prefer: "auto" }));
    await vi.advanceTimersByTimeAsync(SAMPLE_DELAY_MS);
    expect(await auto).toMatchObject({ direction: "paper", note: "先看论文" });
  });

  it("does not wait less than 1.2s", async () => {
    vi.useFakeTimers();
    const provider = pickProvider({ XUEGEN_FIND_SAMPLE: sampleFile() });
    if (provider === null) throw new Error("no provider");
    let settled = false;
    const pending = provider.find(input()).then((value) => {
      settled = true;
      return value;
    });
    await vi.advanceTimersByTimeAsync(SAMPLE_DELAY_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toBe(true);
  });

  it("ignores the sample env in a packaged app", () => {
    const resources = tempDir();
    mkdirSync(join(resources, "xuegen"), { recursive: true });
    writeFileSync(join(resources, "xuegen", "package.json"), "{}");
    const proc: { resourcesPath?: string } = process as NodeJS.Process & { resourcesPath?: string };
    const saved = proc.resourcesPath;
    proc.resourcesPath = resources;
    try {
      expect(pickProvider({ XUEGEN_FIND_SAMPLE: sampleFile() })).toBeNull();
    } finally {
      if (saved === undefined) delete proc.resourcesPath;
      else proc.resourcesPath = saved;
    }
  });

  it("throws a readable error when the sample file is missing", async () => {
    vi.useFakeTimers();
    const provider = pickProvider({ XUEGEN_FIND_SAMPLE: join(tempDir(), "missing.json") });
    if (provider === null) throw new Error("no provider");
    const pending = provider.find(input());
    const assertion = expect(pending).rejects.toThrow("示例资料");
    await vi.advanceTimersByTimeAsync(SAMPLE_DELAY_MS);
    await assertion;
  });
});
