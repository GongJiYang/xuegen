// @vitest-environment node
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentToHostEvent } from "../shared/protocol.js";
import { createCanvas, patchCanvas, readCanvas } from "./canvas-store.js";
import { materialSplitCall, type SideCallContext } from "./side-calls.js";

const { completeSimple } = vi.hoisted(() => ({ completeSimple: vi.fn() }));

vi.mock("@earendil-works/pi-ai/compat", () => ({ completeSimple }));

let base: string;
let home: string;
let vault: string;

beforeEach(() => {
  completeSimple.mockReset();
  base = mkdtempSync(join(tmpdir(), "xuegen-material-split-call-"));
  home = join(base, "home");
  vault = join(base, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(vault, "wiki"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

function fakeSession(): { session: AgentSession; appendCustomEntry: ReturnType<typeof vi.fn> } {
  const appendCustomEntry = vi.fn();
  const model = { provider: "p", id: "chat-model", name: "Chat" };
  const session = {
    sessionId: "s1",
    model,
    sessionManager: { getBranch: () => [], appendCustomEntry },
    modelRuntime: { getAuth: vi.fn().mockResolvedValue({ auth: {} }) },
  } as unknown as AgentSession;
  return { session, appendCustomEntry };
}

function context(session: AgentSession, posted: AgentToHostEvent[]): SideCallContext {
  return {
    session,
    role: { kind: "free" },
    home,
    post: (event) => posted.push(event),
  };
}

describe("materialSplitCall", () => {
  it("runs one standalone call, patches the canvas, stays out of the session and writes a run log line", async () => {
    const created = createCanvas(
      vault,
      { title: "C", subject: null, today: "2026-12-22", now: "2026-12-22T00:00:00.000Z" },
      home,
    );
    mkdirSync(join(vault, "raw", "articles"), { recursive: true });
    writeFileSync(join(vault, "raw", "articles", "a.md"), "# Book\nIntro\n## Part A\nbody\n## Part B\nend", "utf8");
    patchCanvas(
      vault,
      created.id,
      {
        addNodes: [
          {
            id: "n1",
            type: "text",
            x: 10,
            y: 20,
            width: 320,
            height: 200,
            text: "# Book",
            xuegen: {
              kind: "material",
              format: "md",
              title: "Book",
              file: "raw/articles/a.md",
              status: "needs-model",
              sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 6 }],
            },
          },
        ],
      },
      "2026-12-22T00:00:00.000Z",
    );
    patchCanvas(vault, created.id, { setNodes: [{ id: "n1", x: 99, y: 88 }] }, "2026-12-22T00:01:00.000Z");
    completeSimple.mockResolvedValue({
      content: [{ type: "text", text: '{"sections":[{"title":"Part A","level":2,"from":3},{"title":"Part B","level":2,"from":5}]}' }],
    });
    const { session, appendCustomEntry } = fakeSession();
    const posted: AgentToHostEvent[] = [];
    await materialSplitCall(
      { type: "material-split", requestId: "r1", canvasId: created.id, nodeId: "n1" },
      context(session, posted),
    );
    expect(posted).toEqual([{ type: "material-split-reply", requestId: "r1", ok: true }]);
    expect(appendCustomEntry).not.toHaveBeenCalled();
    const node = readCanvas(vault, created.id).nodes[0];
    expect(node).toMatchObject({ x: 99, y: 88, width: 320, height: 200 });
    expect(node?.xuegen).toMatchObject({ status: "ready", splitBy: "model" });
    const runsDir = join(home, "runs");
    const files = readdirSync(runsDir);
    expect(files).toHaveLength(1);
    const records = readFileSync(join(runsDir, files[0] as string), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ session: "s1", role: "free", model: "p/chat-model", llmCalls: 1, outcome: "ok" });
  });

  it("replies with an error when no session or vault is ready", async () => {
    const posted: AgentToHostEvent[] = [];
    await materialSplitCall(
      { type: "material-split", requestId: "r1", canvasId: "notes", nodeId: "n1" },
      context(null as unknown as AgentSession, posted),
    );
    expect(posted).toEqual([
      { type: "material-split-reply", requestId: "r1", ok: false, error: "会话尚未就绪" },
    ]);
  });
});
