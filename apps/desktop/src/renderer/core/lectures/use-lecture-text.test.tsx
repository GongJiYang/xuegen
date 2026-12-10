import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { stripLectureFrontmatter, useLectureText, type LectureText } from "./use-lecture-text.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

let current: LectureText | null = null;

function Harness({ path }: { path: string | null }) {
  const state = useLectureText(path);
  useEffect(() => {
    current = state;
  });
  return null;
}

beforeEach(() => {
  current = null;
  clientMock.data.mockReset();
});

describe("useLectureText", () => {
  it("stays idle without a path and sends nothing", async () => {
    render(<Harness path={null} />);
    await waitFor(() => expect(current?.status).toBe("idle"));
    expect(clientMock.data).not.toHaveBeenCalled();
  });

  it("reads the page and drops the frontmatter and the leading heading", async () => {
    clientMock.data.mockResolvedValue({
      ok: true,
      data: {
        path: "wiki/courses/a/lectures/raw/x.md",
        title: "原文",
        markdown: "---\nkind: lecture-raw\n---\n\n# 原文\n\n正文",
      },
    });
    render(<Harness path="wiki/courses/a/lectures/raw/x.md" />);
    await waitFor(() => expect(current?.status).toBe("ready"));
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "wiki.read", path: "wiki/courses/a/lectures/raw/x.md" });
    expect(current?.text).toBe("正文");
  });

  it("reports an error when the page cannot be read", async () => {
    clientMock.data.mockResolvedValue({ ok: false, code: "unknown", error: "读不到" });
    render(<Harness path="wiki/courses/a/lectures/x.md" />);
    await waitFor(() => expect(current?.status).toBe("error"));
    expect(current?.text).toBe("");
  });

  it("strips only a leading frontmatter block", () => {
    expect(stripLectureFrontmatter("---\na: b\n---\nbody")).toBe("body");
    expect(stripLectureFrontmatter("text ---\na: b\n---\n")).toBe("text ---\na: b\n---\n");
  });

  it("drops the frontmatter and the leading level-one heading", () => {
    const page = "---\nkind: lecture-raw\n---\n\n# discrete-math-epp · 2026-11-18 上课原文\n\n## 学根\n\n正文";
    expect(stripLectureFrontmatter(page)).toBe("## 学根\n\n正文");
  });

  it("keeps a page whose first heading is level two", () => {
    const page = "---\nkind: lecture-raw\n---\n\n## 学根\n\n正文";
    expect(stripLectureFrontmatter(page)).toBe("\n## 学根\n\n正文");
  });

  it("drops a leading level-one heading even without frontmatter", () => {
    expect(stripLectureFrontmatter("# 原文\n\n正文")).toBe("正文");
  });
});
