import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import type { LearningMap } from "@shared/learning-map.js";
import { useLearningMap, type LearningMapResource } from "./use-learning-map.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const MAP: LearningMap = {
  date: "2026-11-17",
  route: "计算机知识体系 v19",
  cycle: "C1",
  layers: [
    {
      name: "A 数学与理论基础",
      subjects: [
        {
          id: "discrete-math",
          name: "离散数学",
          state: "now",
          cycle: "C1",
          lessons: { done: 5, total: 15 },
          reading: null,
          concepts: 13,
          related: [],
        },
      ],
    },
  ],
  counts: { subjects: 1, now: 1, aux: 0, concepts: 13 },
};

let resource: LearningMapResource | null = null;

function Harness() {
  const current = useLearningMap();
  useEffect(() => {
    resource = current;
  });
  return null;
}

beforeEach(() => {
  resource = null;
  clientMock.data.mockReset();
  clientMock.data.mockResolvedValue({ ok: true, data: MAP });
});

describe("useLearningMap", () => {
  it("按 map.subjects 取数并切成地图视图", async () => {
    render(<Harness />);
    await waitFor(() => expect(resource?.state.status).toBe("ready"));
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "map.subjects", today: expect.any(String) });
    if (resource?.state.status !== "ready") throw new Error("not ready");
    expect(resource.state.value.lanes).toHaveLength(1);
    expect(resource.state.value.lanes[0]!.nodes[0]!.name).toBe("离散数学");
  });

  it("失败时状态为 error", async () => {
    clientMock.data.mockResolvedValue({ ok: false, code: "unknown", error: "坏了" });
    render(<Harness />);
    await waitFor(() => expect(resource?.state.status).toBe("error"));
  });
});
