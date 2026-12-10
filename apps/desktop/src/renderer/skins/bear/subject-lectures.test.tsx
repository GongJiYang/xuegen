import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SubjectLectures } from "@shared/lectures.js";
import { lectureStrings } from "../../core/lectures/strings.js";
import { LecturesTab } from "./subject-lectures.js";

// jsdom 环境里 import.meta.url 不是 file:，照 history-dialog.test.tsx 用 cwd。
const CSS = readFileSync(join(process.cwd(), "src/renderer/skins/bear/skin.css"), "utf8");
const PREFIX = '[data-skin="bear"] ';

/** Every `selector { body }` pair whose selector mentions `needle`. */
function rulesMatching(needle: string): { selector: string; body: string }[] {
  const found: { selector: string; body: string }[] = [];
  const RULE = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of CSS.matchAll(RULE)) {
    const selector = match[1] ?? "";
    const body = match[2] ?? "";
    if (selector.includes(needle)) found.push({ selector: selector.trim(), body });
  }
  return found;
}

const lecturesMock = vi.hoisted(() => ({ useSubjectLectures: vi.fn() }));
const textMock = vi.hoisted(() => ({ useLectureText: vi.fn() }));
vi.mock("../../core/lectures/use-subject-lectures.js", () => lecturesMock);
vi.mock("../../core/lectures/use-lecture-text.js", () => textMock);

const A = "wiki/courses/discrete-math-epp/lectures/raw/2026-12-07-a.md";
const B = "wiki/courses/discrete-math-epp/lectures/raw/2026-12-07-b.md";
const C = "wiki/courses/other/lectures/raw/2026-12-08-c.md";
const NOTE = "wiki/courses/discrete-math-epp/lectures/2026-12-07-d6.md";

function data(overrides: Partial<SubjectLectures> = {}): SubjectLectures {
  return {
    subject: "discrete-math",
    courses: [
      {
        slug: "discrete-math-epp",
        title: "离散数学",
        raw: [
          { path: A, date: "2026-12-07", session: "a", lessons: ["D6"], topic: "直接证明与反例" },
          { path: B, date: "2026-12-07", session: "b", lessons: ["D6"], topic: null },
        ],
        notes: [{ path: NOTE, title: "D6 · 直接证明与反例", date: "2026-12-07", sources: ["2026-12-07-a.md"] }],
      },
      {
        slug: "other",
        title: "另一门课",
        raw: [{ path: C, date: "2026-12-08", session: "c", lessons: ["D5"], topic: "量词" }],
        notes: [],
      },
    ],
    ...overrides,
  };
}

function ready(value: SubjectLectures) {
  return { state: { status: "ready", value }, reload: vi.fn(), mutate: vi.fn() };
}

function renderTab(overrides: { data?: SubjectLectures; onLectureNotes?: (slug: string, text: string) => void } = {}) {
  const onLectureNotes = overrides.onLectureNotes ?? vi.fn();
  const rendered = render(
    <LecturesTab
      subjectId="discrete-math"
      courseTitles={{ "discrete-math-epp": "离散数学", other: "另一门课" }}
      onLectureNotes={onLectureNotes}
      renderMarkdown={(markdown) => <div data-testid="md">{markdown}</div>}
    />,
  );
  return { ...rendered, onLectureNotes };
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  lecturesMock.useSubjectLectures.mockReturnValue(ready(data()));
  textMock.useLectureText.mockImplementation((path: string | null) =>
    path === null ? { status: "idle", text: "" } : { status: "ready", text: `text:${path}` },
  );
});

describe("LecturesTab", () => {
  it("按课次列出原文与已写好的讲义", () => {
    renderTab();
    expect(screen.getByText("D6")).toBeTruthy();
    expect(screen.getByText("直接证明与反例")).toBeTruthy();
    expect(screen.getAllByText("2026-12-07 上课原文")).toHaveLength(2);
    expect(screen.getByText("D5")).toBeTruthy();
    expect(screen.getByText(lectureStrings.notesHead)).toBeTruthy();
    expect(screen.getByText("D6 · 直接证明与反例")).toBeTruthy();
  });

  it("勾两份原文后按钮可点，文案写「已选 2 份原文」", async () => {
    const { container } = renderTab();
    const boxes = [...container.querySelectorAll<HTMLInputElement>(".bear-lx-sess input")];
    await userEvent.click(boxes[1]!);
    await userEvent.click(boxes[2]!);
    expect(screen.getByText("已选 2 份原文")).toBeTruthy();
    expect((screen.getByRole("button", { name: lectureStrings.go }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("跨课勾选只留同一门课的最后一份", async () => {
    const { container } = renderTab();
    const boxes = [...container.querySelectorAll<HTMLInputElement>(".bear-lx-sess input")];
    await userEvent.click(boxes[0]!);
    await userEvent.click(boxes[1]!);
    expect(boxes[0]?.checked).toBe(false);
    expect(boxes[1]?.checked).toBe(true);
    expect(screen.getByText("已选 1 份原文")).toBeTruthy();
  });

  it("勾到的路径取不到课程时不发整理提示", async () => {
    lecturesMock.useSubjectLectures.mockReturnValue(
      ready({
        subject: "discrete-math",
        courses: [
          {
            slug: "stray",
            title: "路径不对",
            raw: [{ path: "lectures/raw/stray.md", date: "2026-12-09", session: "x", lessons: ["D1"], topic: null }],
            notes: [],
          },
        ],
      }),
    );
    const onLectureNotes = vi.fn();
    const { container } = renderTab({ onLectureNotes });
    const boxes = [...container.querySelectorAll<HTMLInputElement>(".bear-lx-sess input")];
    await userEvent.click(boxes[0]!);
    await userEvent.click(screen.getByRole("button", { name: lectureStrings.go }));
    expect(onLectureNotes).not.toHaveBeenCalled();
  });

  it("点「整理成讲义」把带两条路径的提示词发给这门课的会话", async () => {
    const onLectureNotes = vi.fn();
    const { container } = renderTab({ onLectureNotes });
    const boxes = [...container.querySelectorAll<HTMLInputElement>(".bear-lx-sess input")];
    await userEvent.click(boxes[1]!);
    await userEvent.click(boxes[2]!);
    await userEvent.click(screen.getByRole("button", { name: lectureStrings.go }));
    expect(onLectureNotes).toHaveBeenCalledTimes(1);
    const [slug, text] = onLectureNotes.mock.calls[0]!;
    expect(slug).toBe("discrete-math-epp");
    expect(text).toContain("/skill:lecture-notes");
    expect(text).toContain(`《离散数学》`);
    expect(text).toContain(`- ${A}`);
    expect(text).toContain(`- ${B}`);
    expect(screen.getByText(lectureStrings.pickHint)).toBeTruthy();
  });

  it("点讲义在右侧读，能切到它整理自的原文", async () => {
    renderTab();
    await userEvent.click(screen.getByRole("button", { name: /D6 · 直接证明与反例/ }));
    expect(screen.getAllByText("D6 · 直接证明与反例").length).toBeGreaterThan(0);
    expect(screen.getByText(`text:${NOTE}`)).toBeTruthy();
    expect(screen.getByText(lectureStrings.meta("12-07"))).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: lectureStrings.viewRaw }));
    expect(textMock.useLectureText).toHaveBeenLastCalledWith(A);
    expect(screen.getByText(`text:${A}`)).toBeTruthy();
  });

  it("课次行的主题带 bear-lx-tp，title 写完整主题", () => {
    renderTab();
    const topic = screen.getByText("直接证明与反例");
    expect(topic.className).toBe("bear-lx-tp");
    expect(topic.getAttribute("title")).toBe("直接证明与反例");
  });

  it("没有原文时阅读区写「这一科还没有上课原文」", () => {
    lecturesMock.useSubjectLectures.mockReturnValue(ready({ subject: "discrete-math", courses: [] }));
    renderTab();
    expect(screen.getByText(lectureStrings.none)).toBeTruthy();
  });
});

describe("讲义页签 in CSS", () => {
  it("不可点的「整理成讲义」按钮看得见字：用 --soft，不用白字", () => {
    const rules = rulesMatching(`${PREFIX}.bear-lx-go:disabled`);
    expect(rules).toHaveLength(1);
    const body = rules[0]!.body;
    expect(body).toContain("color: var(--soft)");
    expect(body).not.toContain("#fff");
  });

  it("课次行不折行：课次、日期、状态 nowrap，主题收窄后省略", () => {
    const topic = rulesMatching(`${PREFIX}.bear-lx-tp`);
    expect(topic).toHaveLength(1);
    expect(topic[0]!.body).toContain("text-overflow: ellipsis");
    const nowrap = rulesMatching(".bear-lx-d").filter((item) => item.body.includes("white-space: nowrap"));
    expect(nowrap).toHaveLength(1);
    expect(nowrap[0]!.selector).toContain(".bear-lx-lt b");
    expect(nowrap[0]!.selector).toContain(".bear-lx-st");
  });
});
