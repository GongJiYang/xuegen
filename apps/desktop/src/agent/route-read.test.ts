import { describe, expect, it, vi } from "vitest";
import type { RouteReadRequest } from "../shared/route-read.js";
import { extractJson, ROUTE_READ_CHARS, routeReadPrompt, runRouteRead, type RouteReadDeps } from "./route-read.js";

const request: RouteReadRequest = { type: "route-read", requestId: "r1", slug: "my-plan", text: "计划" };

function deps(overrides: Partial<RouteReadDeps> = {}): RouteReadDeps {
  return {
    readPlan: () => Promise.resolve({ plan: "第一行\n第二行", sourceRef: "计划.md" }),
    readRoute: () => Promise.resolve(null),
    subjects: () => Promise.resolve(["离散数学", "英语"]),
    complete: () => Promise.resolve('{"version":1}'),
    save: () => Promise.resolve({ ok: true }),
    ...overrides,
  };
}

describe("routeReadPrompt", () => {
  const prompt = routeReadPrompt({
    plan: "第一行\n第二行",
    sourceRef: "计划.md",
    route: null,
    subjects: ["离散数学", "英语"],
  });

  it("numbers the plan lines from 1", () => {
    expect(prompt.user).toContain("1: 第一行\n2: 第二行");
    expect(prompt.user).toContain('<计划 来源="计划.md">');
  });

  it("says when there is no route page yet", () => {
    expect(prompt.user).toContain("（还没有路线页）");
  });

  it("includes the current route page when there is one", () => {
    const withRoute = routeReadPrompt({
      plan: "计划",
      sourceRef: "计划.md",
      route: "## C1 离散",
      subjects: [],
    });
    expect(withRoute.user).toContain("## C1 离散");
    expect(withRoute.user).not.toContain("（还没有路线页）");
  });

  it("lists the subjects already in the vault", () => {
    expect(prompt.user).toContain("库里已有的科目：离散数学、英语");
  });

  it("tells the model to write 4 when deepPerWeek is unreadable", () => {
    expect(prompt.user).toContain("完全读不出时写 4");
  });

  it("truncates a long plan to ROUTE_READ_CHARS", () => {
    const long = routeReadPrompt({
      plan: "a".repeat(ROUTE_READ_CHARS + 100),
      sourceRef: "计划.md",
      route: null,
      subjects: [],
    });
    const start = long.user.indexOf("\n") + 1;
    const body = long.user.slice(start, long.user.indexOf("\n</计划>"));
    expect(body.length).toBeLessThanOrEqual(ROUTE_READ_CHARS);
    expect(long.user).not.toContain("a".repeat(ROUTE_READ_CHARS));
  });
});

describe("extractJson", () => {
  it("returns a bare object trimmed", () => {
    expect(extractJson('  {"version":1} \n')).toBe('{"version":1}');
  });

  it("unwraps a json code fence", () => {
    expect(extractJson('```json\n{"version":1}\n```')).toBe('{"version":1}');
  });

  it("unwraps a bare code fence", () => {
    expect(extractJson('```\n{"version":1}\n```')).toBe('{"version":1}');
  });

  it("takes the first { through the last }", () => {
    expect(extractJson('好的 {"a":{"b":2}} 就这些')).toBe('{"a":{"b":2}}');
  });

  it("returns null when there is no object", () => {
    expect(extractJson("没有 JSON")).toBeNull();
  });
});

describe("runRouteRead", () => {
  it("saves the first JSON and replies ok", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true });
    const reply = await runRouteRead(request, deps({ save }));
    expect(reply).toEqual({ type: "route-read-reply", requestId: "r1", ok: true, slug: "my-plan" });
    expect(save).toHaveBeenCalledWith("my-plan", '{"version":1}');
  });

  it("retries once when the first save fails, and reports the error in the second prompt", async () => {
    const complete = vi.fn().mockResolvedValue('{"version":1}');
    const save = vi.fn().mockResolvedValueOnce({ ok: false, error: "缺 title" }).mockResolvedValueOnce({ ok: true });
    const reply = await runRouteRead(request, deps({ complete, save }));
    expect(reply).toEqual({ type: "route-read-reply", requestId: "r1", ok: true, slug: "my-plan" });
    expect(complete).toHaveBeenCalledTimes(2);
    const secondUser = complete.mock.calls[1]?.[1] as string;
    expect(secondUser).toContain("上一次的输出有问题：缺 title");
  });

  it("fails when both attempts produce no JSON", async () => {
    const complete = vi.fn().mockResolvedValue("没有 JSON");
    const reply = await runRouteRead(request, deps({ complete }));
    expect(reply).toEqual({ type: "route-read-reply", requestId: "r1", ok: false, error: "没有读出 JSON" });
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it("fails with the last save error when the retry fails too", async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: "第一次错" })
      .mockResolvedValueOnce({ ok: false, error: "第二次错" });
    const reply = await runRouteRead(request, deps({ save }));
    expect(reply).toEqual({ type: "route-read-reply", requestId: "r1", ok: false, error: "第二次错" });
  });

  it("fails with the message when reading the plan throws", async () => {
    const reply = await runRouteRead(
      request,
      deps({ readPlan: () => Promise.reject(new Error("读不了这个 PDF：坏文件")) }),
    );
    expect(reply).toEqual({ type: "route-read-reply", requestId: "r1", ok: false, error: "读不了这个 PDF：坏文件" });
  });
});
