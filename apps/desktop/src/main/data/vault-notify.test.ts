// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { handleDataRequest } from "./handler.js";
import { runDataRequest, writeScope, writesVault } from "./vault-notify.js";

vi.mock("./handler.js", () => ({ handleDataRequest: vi.fn() }));

const handler = vi.mocked(handleDataRequest);

describe("writesVault", () => {
  it("写库的请求种类算写入", () => {
    for (const kind of [
      "routine.edit",
      "calendar.write",
      "cycle.accept",
      "course.afterDone",
      "course.feedback",
      "course.finish",
      "course.unfinish",
      "shelf.done",
      "plan.draftAccept",
      "plan.undo",
      "history.undo",
      "subject.create",
    ] as const) {
      expect(writesVault(kind)).toBe(true);
    }
  });

  it("subject.create 写库，通知范围是全部", () => {
    expect(writeScope("subject.create")).toBe("all");
  });

  it("读库的请求种类不算写入", () => {
    for (const kind of [
      "courses.list",
      "routine.list",
      "cycle.day",
      "shelf.list",
      "subject.outline",
      "wiki.read",
      "course.recordStatus",
      "skills.list",
      "anki.status",
    ] as const) {
      expect(writesVault(kind)).toBe(false);
    }
  });
});

describe("runDataRequest", () => {
  it("写库成功后才通知", async () => {
    const notify = vi.fn();
    handler.mockResolvedValueOnce({ ok: true, data: {} as never });
    await runDataRequest({ kind: "routine.edit", op: "check", name: "背单词", date: "2026-12-15" }, notify);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("失败不通知", async () => {
    const notify = vi.fn();
    handler.mockResolvedValueOnce({ ok: false, code: "unknown", error: "坏了" });
    await runDataRequest({ kind: "routine.edit", op: "check", name: "背单词", date: "2026-12-15" }, notify);
    expect(notify).not.toHaveBeenCalled();
  });


  it("画布类请求发 canvas 范围，canvas.addMaterial 和其他写库发全部", async () => {
    handler.mockResolvedValue({ ok: true, data: {} as never });
    const notify = vi.fn();
    for (const request of [
      { kind: "canvas.create", title: "", subject: null },
      { kind: "canvas.patch", id: "a", patch: {} },
      { kind: "canvas.trash", id: "a" },
      { kind: "canvas.restore", id: "a" },
    ] as const) {
      notify.mockClear();
      await runDataRequest(request, notify);
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenLastCalledWith("canvas");
    }
    for (const request of [
      { kind: "canvas.addMaterial", id: "a", source: { file: "raw/a.md" }, x: 0, y: 0 },
      { kind: "routine.edit", op: "check", name: "背单词", date: "2026-12-15" },
    ] as const) {
      notify.mockClear();
      await runDataRequest(request, notify);
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify.mock.calls.at(-1)).toEqual([]);
    }
  });

  it("读库不通知", async () => {
    const notify = vi.fn();
    handler.mockResolvedValueOnce({ ok: true, data: [] });
    await runDataRequest({ kind: "courses.list" }, notify);
    expect(notify).not.toHaveBeenCalled();
  });
});
