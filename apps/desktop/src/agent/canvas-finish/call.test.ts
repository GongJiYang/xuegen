// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentToHostEvent } from "../../shared/protocol.js";
import { canvasFinishCall } from "./call.js";
import type { SideCallContext } from "../side-calls.js";

let base: string;
let home: string;
let vault: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "xuegen-canvas-finish-call-"));
  home = join(base, "home");
  vault = join(base, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(vault, "wiki", "canvases"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

function context(posted: AgentToHostEvent[]): SideCallContext {
  return {
    session: null,
    role: { kind: "free" },
    home,
    post: (event) => posted.push(event),
  };
}

const request = {
  type: "canvas-finish" as const,
  requestId: "r1",
  canvasId: "2026-12-22-01",
  lesson: "epp/D10",
  record: "2026-12-29-01",
};

describe("canvasFinishCall", () => {
  it("replies idle to status without an open session", async () => {
    const posted: AgentToHostEvent[] = [];
    await canvasFinishCall({ ...request, action: "status" }, context(posted));
    expect(posted).toEqual([
      { type: "canvas-finish-reply", requestId: "r1", ok: true, state: "idle" },
    ]);
  });

  it("replies idle to stop when nothing is running, still without an open session", async () => {
    const posted: AgentToHostEvent[] = [];
    await canvasFinishCall({ ...request, action: "stop" }, context(posted));
    expect(posted).toEqual([
      { type: "canvas-finish-reply", requestId: "r1", ok: true, state: "idle" },
    ]);
  });

  it("replies an error when no vault is configured", async () => {
    rmSync(join(home, "wiki.json"));
    const posted: AgentToHostEvent[] = [];
    await canvasFinishCall({ ...request, action: "status" }, context(posted));
    expect(posted).toEqual([
      {
        type: "canvas-finish-reply",
        requestId: "r1",
        ok: false,
        error: "还没有设置学习库",
      },
    ]);
  });
});
