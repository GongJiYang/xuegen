// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SourceMeta } from "../../shared/model-sources.js";
import { SOURCES_FILE, readSourcesMeta, recordTest, writeSourcesMeta } from "./sources-meta.js";

const homes: string[] = [];

function tempHome(): string {
  const home = mkdtempSync(join(tmpdir(), "xuegen-keys-"));
  homes.push(home);
  return home;
}

afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

describe("sources-meta", () => {
  it("写入后再读相同", () => {
    const home = tempHome();
    const meta: Record<string, SourceMeta> = {
      deepseek: {
        name: "DeepSeek 官方",
        kind: "deepseek",
        test: "ok",
        testedAt: "2026-12-14T08:00:00.000Z",
        ms: 800,
      },
      relay: { name: "中转", kind: "gateway", test: "untested" },
    };
    writeSourcesMeta(home, meta);
    expect(readSourcesMeta(home)).toEqual(meta);
  });

  it("文件不存在或乱码时返回空对象", () => {
    const home = tempHome();
    expect(readSourcesMeta(home)).toEqual({});
    writeFileSync(join(home, SOURCES_FILE), "{ broken");
    expect(readSourcesMeta(home)).toEqual({});
  });

  it("不合格的项被丢掉", () => {
    const home = tempHome();
    writeFileSync(
      join(home, SOURCES_FILE),
      JSON.stringify({
        good: { name: "好", kind: "openai", test: "auth" },
        badName: { name: 1, kind: "openai", test: "ok" },
        badKind: { name: "x", kind: "other", test: "ok" },
        badTest: { name: "x", kind: "openai", test: "weird" },
        notObject: "nope",
      }),
    );
    expect(readSourcesMeta(home)).toEqual({
      good: { name: "好", kind: "openai", test: "auth" },
    });
  });

  it("recordTest 更新测试结果并写入耗时", () => {
    const meta: Record<string, SourceMeta> = {
      deepseek: { name: "DeepSeek", kind: "deepseek", test: "untested" },
    };
    const now = new Date("2026-12-15T01:02:03.000Z");
    const next = recordTest(meta, "deepseek", { state: "ok", ms: 800, models: ["m1"] }, now);
    expect(next).not.toBe(meta);
    expect(next.deepseek).toEqual({
      name: "DeepSeek",
      kind: "deepseek",
      test: "ok",
      testedAt: "2026-12-15T01:02:03.000Z",
      ms: 800,
    });
    expect(meta.deepseek?.test).toBe("untested");
  });

  it("recordTest 没有 ms 时删掉旧的 ms", () => {
    const meta: Record<string, SourceMeta> = {
      deepseek: {
        name: "DeepSeek",
        kind: "deepseek",
        test: "ok",
        testedAt: "2026-12-14T00:00:00.000Z",
        ms: 500,
      },
    };
    const now = new Date("2026-12-15T01:02:03.000Z");
    const next = recordTest(meta, "deepseek", { state: "unreachable", models: [] }, now);
    expect(next.deepseek).toEqual({
      name: "DeepSeek",
      kind: "deepseek",
      test: "unreachable",
      testedAt: "2026-12-15T01:02:03.000Z",
    });
    expect("ms" in (next.deepseek ?? {})).toBe(false);
  });

  it("recordTest 遇到不存在的 id 原样返回", () => {
    const meta: Record<string, SourceMeta> = {
      deepseek: { name: "DeepSeek", kind: "deepseek", test: "ok" },
    };
    const now = new Date("2026-12-15T01:02:03.000Z");
    const next = recordTest(meta, "missing", { state: "ok", ms: 10, models: [] }, now);
    expect(next).toEqual(meta);
    expect("missing" in next).toBe(false);
  });
});
