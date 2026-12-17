// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { handleDataRequest } from "./handler.js";
import { runDataRequest, writesVault } from "./vault-notify.js";

vi.mock("./handler.js", () => ({ handleDataRequest: vi.fn() }));

const handler = vi.mocked(handleDataRequest);

describe("writesVault", () => {
  it("写库的请求种类算写入", () => {
    for (const kind of [
      "routine.edit",
      "calendar.write",
      "cycle.accept",
      "course.afterDone",
      "shelf.done",
      "plan.draftAccept",
      "plan.undo",
      "history.undo",
    ] as const) {
      expect(writesVault(kind)).toBe(true);
    }
  });

  it("读库的请求种类不算写入", () => {
    for (const kind of [
      "courses.list",
      "routine.list",
      "cycle.day",
      "shelf.list",
      "subject.outline",
      "wiki.read",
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

  it("读库不通知", async () => {
    const notify = vi.fn();
    handler.mockResolvedValueOnce({ ok: true, data: [] });
    await runDataRequest({ kind: "courses.list" }, notify);
    expect(notify).not.toHaveBeenCalled();
  });
});
