import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import type { CourseToday } from "@shared/course-today.js";
import { useNextLesson } from "./use-next-lesson.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const lesson = (id: string, date: string): CourseToday["nextLesson"] => ({
  id,
  date,
  plannedDate: date,
  kind: "new",
  content: `第 ${id.slice(1)} 课`,
  material: "书",
  doneWhen: "能复述",
  done: false,
});

const COURSES: CourseToday[] = [
  {
    slug: "discrete-math",
    title: "离散数学",
    hasSchedule: true,
    archived: false,
    todayLesson: null,
    nextLesson: lesson("D6", "2026-11-19"),
    defaultLesson: lesson("D6", "2026-11-19"),
    upcoming: lesson("D7", "2026-11-24"),
    plannedToday: [],
    overdue: [],
  },
];

let latest: { id: string; date: string } | null | undefined | "unset" = "unset";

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
  clientMock.data.mockResolvedValue({ ok: true, data: COURSES });
});

describe("useNextLesson", () => {
  it("does not ask before the course has been closed", () => {
    render(<Harness slug="discrete-math" closed={0} />);
    expect(latest).toBeUndefined();
    expect(clientMock.data).not.toHaveBeenCalled();
  });

  it("asks course.today after a close and returns that course's next id", async () => {
    render(<Harness slug="discrete-math" closed={1} />);
    await waitFor(() => expect(latest).toEqual({ id: "D6", date: "2026-11-19" }));
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "course.today",
      today: expect.any(String),
    });
  });

  it("uses the default lesson even when nextLesson differs", async () => {
    clientMock.data.mockResolvedValue({
      ok: true,
      data: [{ ...COURSES[0]!, nextLesson: lesson("D9", "2026-12-01"), defaultLesson: lesson("D5", "2026-11-18") }],
    });
    render(<Harness slug="discrete-math" closed={1} />);
    await waitFor(() => expect(latest).toEqual({ id: "D5", date: "2026-11-18" }));
  });

  it("returns null when the course is not in the answer or has no default lesson", async () => {
    clientMock.data.mockResolvedValue({
      ok: true,
      data: [{ ...COURSES[0]!, nextLesson: null, defaultLesson: null }],
    });
    render(<Harness slug="discrete-math" closed={1} />);
    await waitFor(() => expect(latest).toBeNull());
  });

  it("还没问到结果时给 undefined，和「没有下一节」的 null 分开", async () => {
    clientMock.data.mockReturnValue(new Promise(() => {}));
    render(<Harness slug="discrete-math" closed={1} />);
    await waitFor(() => expect(clientMock.data).toHaveBeenCalled());
    expect(latest).toBeUndefined();
  });

  it("asks again when another close happens", async () => {
    const { rerender } = render(<Harness slug="discrete-math" closed={1} />);
    await waitFor(() => expect(clientMock.data).toHaveBeenCalledTimes(1));
    rerender(<Harness slug="discrete-math" closed={2} />);
    await waitFor(() => expect(clientMock.data).toHaveBeenCalledTimes(2));
  });
});
