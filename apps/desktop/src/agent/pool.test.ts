import { describe, expect, it } from "vitest";
import { MAX_STREAMING, SessionPool, type PoolSession } from "./pool.js";

interface FakeEntry {
  session: PoolSession;
}

function fake(
  sessionId: string,
  options: { file?: string | undefined; streaming?: boolean; disposed?: string[] } = {},
): FakeEntry {
  const disposed = options.disposed;
  return {
    session: {
      sessionId,
      sessionFile: options.file,
      isStreaming: options.streaming ?? false,
      dispose: () => {
        disposed?.push(sessionId);
      },
    },
  };
}

describe("SessionPool", () => {
  it("starts empty", () => {
    const pool = new SessionPool<FakeEntry>();
    expect(pool.active).toBeNull();
    expect(pool.get("a")).toBeUndefined();
  });

  it("disposes the previous active session when it is idle", () => {
    const disposed: string[] = [];
    const pool = new SessionPool<FakeEntry>();
    const first = fake("a", { disposed });
    const second = fake("b", { disposed });
    pool.activate(first);
    pool.activate(second);
    expect(pool.active).toBe(second);
    expect(pool.get("a")).toBeUndefined();
    expect(disposed).toEqual(["a"]);
  });

  it("keeps the previous active session when it is still answering", () => {
    const disposed: string[] = [];
    const pool = new SessionPool<FakeEntry>();
    const first = fake("a", { streaming: true, disposed });
    const second = fake("b", { disposed });
    pool.activate(first);
    pool.activate(second);
    expect(pool.active).toBe(second);
    expect(pool.get("a")).toBe(first);
    expect(disposed).toEqual([]);
  });

  it("does not dispose the active session when it is activated again", () => {
    const disposed: string[] = [];
    const pool = new SessionPool<FakeEntry>();
    const only = fake("a", { disposed });
    pool.activate(only);
    pool.activate(only);
    expect(pool.active).toBe(only);
    expect(disposed).toEqual([]);
  });

  it("finds a pooled session by its session file", () => {
    const pool = new SessionPool<FakeEntry>();
    const first = fake("a", { file: "/sessions/a.jsonl", streaming: true });
    const second = fake("b", { file: "/sessions/b.jsonl" });
    pool.activate(first);
    pool.activate(second);
    expect(pool.findByFile("/sessions/a.jsonl")).toBe(first);
    expect(pool.findByFile("/sessions/b.jsonl")).toBe(second);
    expect(pool.findByFile("/sessions/missing.jsonl")).toBeUndefined();
  });

  it("disposes a settled background session and reports it", () => {
    const disposed: string[] = [];
    const pool = new SessionPool<FakeEntry>();
    const background = fake("a", { streaming: true, disposed });
    const active = fake("b", { disposed });
    pool.activate(background);
    pool.activate(active);
    expect(pool.settle("a")).toBe(true);
    expect(pool.get("a")).toBeUndefined();
    expect(disposed).toEqual(["a"]);
  });

  it("keeps the active session when it settles", () => {
    const disposed: string[] = [];
    const pool = new SessionPool<FakeEntry>();
    const active = fake("a", { streaming: true, disposed });
    pool.activate(active);
    expect(pool.settle("a")).toBe(false);
    expect(pool.active).toBe(active);
    expect(disposed).toEqual([]);
  });

  it("reports an unknown session as not settled", () => {
    const pool = new SessionPool<FakeEntry>();
    expect(pool.settle("nope")).toBe(false);
  });

  it("lists the files of the answering sessions in the order they joined", () => {
    const pool = new SessionPool<FakeEntry>();
    const first = fake("a", { file: "/sessions/a.jsonl", streaming: true });
    const second = fake("b", { file: "/sessions/b.jsonl", streaming: true });
    const noFile = fake("c", { streaming: true });
    const idle = fake("d", { file: "/sessions/d.jsonl" });
    for (const entry of [first, second, noFile, idle]) pool.activate(entry);
    expect(pool.streamingFiles()).toEqual(["/sessions/a.jsonl", "/sessions/b.jsonl"]);
  });

  it("refuses a new answer once four sessions are answering", () => {
    const pool = new SessionPool<FakeEntry>();
    const busy = ["a", "b", "c", "d"].map((id) =>
      fake(id, { file: `/sessions/${id}.jsonl`, streaming: true }),
    );
    for (const entry of busy) pool.activate(entry);
    const target = fake("e");
    pool.activate(target);
    expect(pool.streamingFiles()).toHaveLength(MAX_STREAMING);
    expect(pool.canStartAnother("e")).toBe(false);
    expect(pool.canStartAnother("a")).toBe(true);
  });

  it("allows another answer while fewer than four sessions are answering", () => {
    const pool = new SessionPool<FakeEntry>();
    for (const id of ["a", "b", "c"]) pool.activate(fake(id, { streaming: true }));
    pool.activate(fake("d"));
    expect(pool.canStartAnother("d")).toBe(true);
  });

  it("lists every pooled entry", () => {
    const pool = new SessionPool<FakeEntry>();
    const first = fake("a", { file: "/sessions/a.jsonl", streaming: true });
    const second = fake("b", { file: "/sessions/b.jsonl" });
    pool.activate(first);
    pool.activate(second);
    expect(pool.entries().map((entry) => entry.session.sessionId).sort()).toEqual(["a", "b"]);
  });

  it("disposes every pooled session", () => {
    const disposed: string[] = [];
    const pool = new SessionPool<FakeEntry>();
    pool.activate(fake("a", { streaming: true, disposed }));
    pool.activate(fake("b", { disposed }));
    pool.disposeAll();
    expect(disposed).toEqual(["a", "b"]);
    expect(pool.active).toBeNull();
    expect(pool.get("a")).toBeUndefined();
  });
});
