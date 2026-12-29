// @vitest-environment node
import { rmSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LESSON_TARGET } from "../../shared/canvas-teach.js";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { runCanvasAsk } from "./run.js";
import { answerResponse, makeAskDeps, NOW, setupAskFixture, type AskFixture } from "./test-helpers.js";

const fixtures: AskFixture[] = [];

afterEach(() => {
  for (const fixture of fixtures.splice(0)) rmSync(fixture.base, { recursive: true, force: true });
});

function fixture(): AskFixture {
  const created = setupAskFixture();
  patchCanvas(
    created.vault,
    created.canvasId,
    {
      removeNodes: [created.materialId],
      setNodes: [
        {
          id: created.cardId,
          xuegen: {
            source: { material: LESSON_TARGET, section: "ds/D2", title: "环形队列" },
            lesson: "ds/D2",
          },
        },
      ],
    },
    NOW,
  );
  fixtures.push(created);
  return created;
}

describe("ask on a lesson-topic card without a material node", () => {
  it("answers with card text and says there is no original text, without errors", async () => {
    const f = fixture();
    const complete = vi.fn().mockResolvedValue(answerResponse());
    const request = {
      type: "canvas-ask" as const,
      requestId: "r1",
      canvasId: f.canvasId,
      nodeId: f.cardId,
      question: "为什么取余？",
    };
    const reply = await runCanvasAsk(request, makeAskDeps(f, { complete }));
    expect(reply).toMatchObject({ ok: true, requestId: "r1" });
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user).toContain("CARD_FULL");
    expect(user).toContain("这次没有原文");
    if (!reply.ok) return;
    const doc = readCanvas(f.vault, f.canvasId);
    const answer = doc.nodes.find((node) => node.id === reply.nodeId);
    expect(answer?.xuegen.source).toEqual({ node: f.cardId, material: LESSON_TARGET, section: "ds/D2" });
  });
});
