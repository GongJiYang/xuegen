import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { SubjectOutlineView } from "../subject/outline-view.js";
import { usePyramid } from "./use-pyramid.js";

const outlineMock = vi.hoisted(() => ({ useSubjectOutline: vi.fn() }));
vi.mock("../subject/use-subject-outline.js", () => ({
  useSubjectOutline: outlineMock.useSubjectOutline,
}));

const VIEW: SubjectOutlineView = {
  title: "离散数学",
  courses: [
    {
      slug: "discrete-math-epp",
      title: "离散数学",
      book: "epp",
      bookTitle: "离散数学（Epp, 5th ed）",
      short: "Epp",
      summary: "",
      next: null,
      chapters: [
        {
          label: "Ch1",
          title: "命题",
          from: 0,
          to: 0,
          state: "done",
          status: "",
          donePages: 0,
          sections: [
            {
              label: "§1.2",
              title: "集合",
              from: 0,
              to: 0,
              lessons: [{ id: "D1", date: "2026-12-01", dateLabel: "12-01", state: "done" }],
              afterReads: [],
              concepts: [{ title: "子集", path: "concepts/010-subset.md", pages: "" }],
            },
          ],
        },
      ],
      skips: [],
    },
  ],
  concepts: [],
};

let resource: ReturnType<typeof usePyramid> | null = null;

function Harness({ focus }: { focus?: string } = {}) {
  const current = usePyramid(
    "discrete-math",
    "离散数学",
    focus === undefined ? undefined : { focus },
  );
  useEffect(() => {
    resource = current;
  });
  return null;
}

beforeEach(() => {
  resource = null;
  outlineMock.useSubjectOutline.mockReset();
});

describe("usePyramid", () => {
  it("读到科目大纲后给出金字塔树", () => {
    outlineMock.useSubjectOutline.mockReturnValue({
      state: { status: "ready", value: VIEW },
    });
    render(<Harness />);
    expect(outlineMock.useSubjectOutline).toHaveBeenCalledWith("discrete-math", expect.any(String));
    if (resource?.state.status !== "ready") throw new Error("not ready");
    expect(resource.state.value?.root.label).toBe("离散数学");
    expect(resource.state.value?.root.children[0]!.label).toBe("Ch1 命题");
    expect(resource.state.value?.lessonsDone).toBe(1);
    expect(resource.state.value?.concepts).toBe(1);
  });

  it("传 focus 时只展开那一章", () => {
    outlineMock.useSubjectOutline.mockReturnValue({
      state: { status: "ready", value: VIEW },
    });
    render(<Harness focus="ch-别的章" />);
    if (resource?.state.status !== "ready") throw new Error("not ready");
    const chapter = resource.state.value!.root.children[0]!;
    expect(chapter.label).toBe("Ch1 命题（1）");
    expect(chapter.children).toEqual([]);
    expect(chapter.expandable).toBe(true);
  });

  it("没有科目大纲时给 null", () => {
    outlineMock.useSubjectOutline.mockReturnValue({ state: { status: "ready", value: null } });
    render(<Harness />);
    if (resource?.state.status !== "ready") throw new Error("not ready");
    expect(resource.state.value).toBeNull();
  });

  it("加载中照旧给 loading", () => {
    outlineMock.useSubjectOutline.mockReturnValue({ state: { status: "loading" } });
    render(<Harness />);
    expect(resource?.state.status).toBe("loading");
  });

  it("出错照旧给 error", () => {
    outlineMock.useSubjectOutline.mockReturnValue({
      state: { status: "error", code: "unknown", message: "坏了" },
    });
    render(<Harness />);
    expect(resource?.state.status).toBe("error");
  });
});
