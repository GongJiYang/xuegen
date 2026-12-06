import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import type { CourseCompactResult } from "@shared/course-compact.js";
import { useNextLesson } from "./use-next-lesson.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const RESULT: CourseCompactResult = {
  ok: true,
  today: "2026-11-17",
  keepDates: false,
  moves: [],
  endBefore: "2026-12-16",
  endAfter: "2026-12-16",
  freed: [],
  rows: [],
  written: false,
  next: { id: "D6", content: "第 6 课" },
};

let latest: string | null = "unset";

function Harness({ slug, closed }: { slug: string | null; closed: number }) {
  const next = useNextLesson(slug, closed);
  useEffect(() => {
    latest = next;
  });
  return null;
}

beforeEach(() => {
  latest = "unset";
  clientMock.data.mockReset();
  clientMock.data.mockResolvedValue({ ok: true, data: RESULT });
});

describe("useNextLesson", () => {
  it("does not ask before the course has been closed", () => {
    render(<Harness slug="discrete-math" closed={0} />);
    expect(latest).toBeNull();
    expect(clientMock.data).not.toHaveBeenCalled();
  });

  it("asks the script after a close and returns the next id", async () => {
    render(<Harness slug="discrete-math" closed={1} />);
    await waitFor(() => expect(latest).toBe("D6"));
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "course.compactPreview",
      slug: "discrete-math",
      today: expect.any(String),
    });
  });

  it("asks again when another close happens", async () => {
    const { rerender } = render(<Harness slug="discrete-math" closed={1} />);
    await waitFor(() => expect(clientMock.data).toHaveBeenCalledTimes(1));
    rerender(<Harness slug="discrete-math" closed={2} />);
    await waitFor(() => expect(clientMock.data).toHaveBeenCalledTimes(2));
  });
});
