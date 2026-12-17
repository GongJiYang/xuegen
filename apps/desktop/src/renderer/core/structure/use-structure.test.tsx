import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { structureFixture } from "./structure-fixture.js";
import { useStructure } from "./use-structure.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

let state: ReturnType<typeof useStructure>["state"] | null = null;

function Harness({ subject }: { subject: string | null }) {
  const current = useStructure(subject);
  useEffect(() => {
    state = current.state;
  });
  return null;
}

beforeEach(() => {
  state = null;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) =>
    Promise.resolve({ ok: true, data: request.kind === "course.today" ? [] : structureFixture() }),
  );
});

describe("useStructure", () => {
  it("没有科目时不发请求，保持加载中", async () => {
    render(<Harness subject={null} />);
    await waitFor(() => expect(state?.status).toBe("loading"));
    expect(clientMock.data).not.toHaveBeenCalled();
  });

  it("有科目时按 subject.structure 取数", async () => {
    render(<Harness subject="discrete-math" />);
    await waitFor(() => expect(state?.status).toBe("ready"));
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "subject.structure",
      subject: "discrete-math",
      today: expect.any(String),
    });
    if (state?.status !== "ready") throw new Error("not ready");
    expect(state.value.subject.title).toBe("离散数学");
  });

  it("失败时状态为 error", async () => {
    clientMock.data.mockResolvedValue({ ok: false, code: "unknown", error: "坏了" });
    render(<Harness subject="discrete-math" />);
    await waitFor(() => expect(state?.status).toBe("error"));
  });
});
