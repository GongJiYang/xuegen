import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import type { SubjectOutline } from "@shared/subject-outline.js";
import { useSubjectOutline, type SubjectOutlineResource } from "./use-subject-outline.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const OUTLINE: SubjectOutline = {
  subject: { id: "discrete-math", title: "离散数学" },
  courses: [],
  concepts: [],
};

let resource: SubjectOutlineResource | null = null;

function Harness({ subject }: { subject: string | null }) {
  const current = useSubjectOutline(subject, "2026-11-17");
  useEffect(() => {
    resource = current;
  });
  return null;
}

beforeEach(() => {
  resource = null;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) =>
    Promise.resolve({ ok: true, data: request.kind === "course.today" ? [] : OUTLINE }),
  );
});

describe("useSubjectOutline", () => {
  it("没有科目时不发请求，直接 ready null", async () => {
    render(<Harness subject={null} />);
    await waitFor(() => expect(resource?.state.status).toBe("ready"));
    expect(clientMock.data).not.toHaveBeenCalled();
    expect(resource?.state).toEqual({ status: "ready", value: null });
  });

  it("有科目时按 subject.outline 取数并切成视图", async () => {
    render(<Harness subject="discrete-math" />);
    await waitFor(() => expect(resource?.state.status).toBe("ready"));
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "subject.outline",
      subject: "discrete-math",
      today: "2026-11-17",
    });
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "course.today", today: "2026-11-17" });
    expect(resource?.state).toEqual({
      status: "ready",
      value: { title: "离散数学", courses: [], concepts: [] },
    });
  });
});
