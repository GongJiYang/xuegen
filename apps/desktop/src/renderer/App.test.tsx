/**
 * App 的接线测试（ask-1207 ②）：问答会话开着但没有打开概念页时，Shell 拿到的
 * `planbook` 是 null——聊天占满中间；点了回答里的出处链接、打开一页之后才出左边那一页。
 *
 * 只替掉三样与本单无关的外壳：会话控制器（useChat）、皮肤加载（useSkin）和数据通道
 * （client）。其余 hooks 都跑真的，所以这测的是 App 拼 props 的那一处。
 */

import { useContext } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import type { ChatMessage } from "@shared/protocol.js";
import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import type { ChatController } from "./core/chat/useChat.js";
import type { ComposerProps, ShellProps, SkinModule } from "./skins/contract.js";
import type { AskIntroProps } from "./core/domain/ask-intro.js";
import { askStrings } from "./core/domain/ask-strings.js";
import { domainAskMessage } from "./core/board/domain.js";
import { useCourseSlug } from "./core/lesson-article/course-context.js";
import { endStrings } from "./core/chat/end-strings.js";
import { NextLessonContext, type NextLesson } from "./core/course-compact/next-lesson-context.js";
import { compactStrings } from "./core/course-compact/strings.js";
import { withActionMarker } from "./core/chat/action-marker.js";
import { DEFAULT_DESKTOP_SETTINGS } from "@shared/protocol.js";
import { useLearning } from "./core/settings/learning-context.js";

const PAGE_PATH = "/v/wiki/knowledge/concepts/discrete/100-closure.md";
const PAGE: DomainTerm = {
  term: "闭包与静态作用域",
  en: null,
  path: PAGE_PATH,
  page: "闭包与静态作用域",
  kind: "page",
  definition: null,
};
const GLOSSARY: DomainGlossary = {
  subject: "discrete-math",
  title: "离散数学",
  summary: null,
  groups: [
    { label: "离散 D2", course: "discrete-math", lesson: "D2", date: "2026-11-30", terms: [PAGE] },
  ],
  other: [],
};

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("./core/client.js", () => ({
  data: clientMock.data,
  send: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  getSettings: vi.fn(() => Promise.reject(new Error("测试里不读设置"))),
  setSettings: vi.fn(() => Promise.reject(new Error("测试里不写设置"))),
}));

const chatMock = vi.hoisted(() => ({ controller: null as ChatController | null }));
vi.mock("./core/chat/useChat.js", () => ({ useChat: () => chatMock.controller }));

const skinMock = vi.hoisted(() => ({
  props: null as ShellProps | null,
  ask: null as AskIntroProps | null,
  composer: null as ComposerProps | null,
  courseSlug: null as string | null,
  learning: null as Record<string, boolean> | null,
  nextLesson: undefined as NextLesson | null | undefined,
}));
vi.mock("./skins/use-skin.js", () => ({
  useSkin: () => ({ module: fakeSkin(), loadedId: "bear", notice: null }),
}));

/** The slots App renders around the Shell; everything else is never drawn here. */
function fakeSkin(): SkinModule {
  const Empty = (): null => null;
  const Thread = (): null => {
    skinMock.courseSlug = useCourseSlug();
    skinMock.learning = useLearning() as Record<string, boolean>;
    skinMock.nextLesson = useContext(NextLessonContext);
    return null;
  };
  const Composer = (props: ComposerProps): null => {
    skinMock.composer = props;
    return null;
  };
  return {
    slots: {
      Shell: (props: ShellProps) => {
        skinMock.props = props;
        return props.children;
      },
      AskIntro: (props: AskIntroProps) => {
        skinMock.ask = props;
        return null;
      },
      Thread,
      Composer,
      UpdateBar: Empty,
      DayEditor: Empty,
      ControlCard: Empty,
      ControlPanel: Empty,
    } as unknown as SkinModule["slots"],
    motion: {} as SkinModule["motion"],
    content: { Node: Empty } as unknown as SkinModule["content"],
  };
}

function fakeController(messages: ChatMessage[]): ChatController {
  return {
    messages,
    openedHistory: () => messages,
    models: [],
    modelsReason: null,
    currentModel: null,
    thinkingLevel: null,
    thinkingLevels: [],
    agentStatus: "ready",
    streaming: false,
    thinking: false,
    disabled: false,
    notices: [],
    commands: [],
    contextUsage: null,
    compacting: false,
    systemNotes: [],
    compact: vi.fn(),
    send: vi.fn(),
    sendCommand: vi.fn(),
    answerAsk: vi.fn(),
    preface: null,
    setPreface: vi.fn(),
    sendPreface: vi.fn(),
    setRefreshNote: vi.fn(),
    setOnceNote: vi.fn(),
    stop: () => null,
    retract: () => null,
    lastAnswerId: null,
    retry: vi.fn(),
    newSession: vi.fn(),
    continueSession: vi.fn(),
    openSession: vi.fn(() => Promise.resolve(null)),
    guardSwitch: (run) => run(),
    retractedDraft: null,
    takeRetractedDraft: vi.fn(),
    sessionFile: "/sessions/domain.jsonl",
    sessionId: null,
    sessionRole: null,
    setModel: vi.fn(),
    setThinkingLevel: vi.fn(),
    dismissNotice: vi.fn(),
  };
}

/** A 问答 session's first question: the marker is what names the subject. */
function domainMessage(): ChatMessage {
  return {
    id: "m1",
    role: "user",
    markdown: domainAskMessage("discrete-math", "离散数学", "闭包是什么"),
    streaming: false,
    toolCalls: [],
  };
}

beforeEach(() => {
  skinMock.props = null;
  skinMock.ask = null;
  skinMock.composer = null;
  skinMock.courseSlug = null;
  skinMock.learning = null;
  skinMock.nextLesson = undefined;
  chatMock.controller = fakeController([domainMessage()]);
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string; path?: string }) => {
    if (request.kind === "domain.glossary") return Promise.resolve({ ok: true, data: GLOSSARY });
    if (request.kind === "wiki.read")
      return Promise.resolve({ ok: true, data: { path: request.path ?? "", title: "闭包与静态作用域", markdown: "# 闭包\n\n正文。" } });
    return Promise.resolve({ ok: false, code: "unknown", error: "测试里没有这项数据" });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("App 接线：问答会话的左边", () => {
  it("hands the Shell no planbook while a 问答 session has no page open", async () => {
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    expect(skinMock.props?.sessionTitle).toBe("问 · 离散数学");
    expect(skinMock.props?.planbook).toBeNull();
  });

  it("hands the Shell the concept page once a citation link opened one", async () => {
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    const anchor = document.createElement("a");
    anchor.className = "xg-wikilink";
    anchor.href = `#wiki:${encodeURIComponent("knowledge/concepts/discrete/100-closure")}`;
    document.body.append(anchor);
    await act(async () => {
      anchor.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    anchor.remove();

    expect(skinMock.props?.planbook).not.toBeNull();
  });

  it("hands the AskIntro slot the scope line of the open 问答 session", async () => {
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    expect(skinMock.ask).toMatchObject({
      title: "离散数学",
      scope: askStrings.scope(1),
      empty: false,
      suggestions: [],
    });
  });

  it("打开以前的课时 activeCourse 为 null，仍认出所属课程，没学完照旧有下课", async () => {
    chatMock.controller = {
      ...fakeController([
        { id: "a1", role: "assistant", markdown: "讲解", streaming: false, toolCalls: [] },
      ]),
      sessionRole: { kind: "course", slug: "old-course" },
    };
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    expect(skinMock.courseSlug).toBe("old-course");
    const labels = (skinMock.composer?.lessonActions ?? []).map((action) => action.label);
    expect(labels).toContain(endStrings.end);
  });

  it("从侧栏点开以前的课，标题用会话列表那一行的课次和主题", async () => {
    chatMock.controller = {
      ...fakeController([
        { id: "a1", role: "assistant", markdown: "讲解", streaming: false, toolCalls: [] },
      ]),
      sessionRole: { kind: "course", slug: "old-course" },
    };
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "sessions.list") {
        return Promise.resolve({
          ok: true,
          data: [
            {
              file: "/sessions/domain.jsonl",
              startedAt: Date.UTC(2026, 11, 16, 4),
              firstUser: "开始今天的课（课程文件：/wiki/courses/old-course.md）",
              pin: "离散 D7",
              count: 2,
            },
          ],
        });
      }
      if (request.kind === "cycle.month") {
        return Promise.resolve({
          ok: true,
          data: { lessons: { "2026-12-16": [{ course: "old-course", id: "D7", content: "主题" }] }, names: {} },
        });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "测试里没有这项数据" });
    });
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    await waitFor(() => expect(skinMock.props?.sessionTitle).toBe("D7 主题"));
  });

  it("以前的课认不出课号时，标题写科目名", async () => {
    chatMock.controller = {
      ...fakeController([
        { id: "a1", role: "assistant", markdown: "讲解", streaming: false, toolCalls: [] },
      ]),
      sessionRole: { kind: "course", slug: "old-course" },
    };
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "sessions.list") {
        return Promise.resolve({
          ok: true,
          data: [
            {
              file: "/sessions/domain.jsonl",
              startedAt: Date.UTC(2026, 11, 16, 4),
              firstUser: "开始今天的课（课程文件：/wiki/courses/old-course.md）",
              pin: null,
              count: 2,
            },
          ],
        });
      }
      if (request.kind === "cycle.month") {
        return Promise.resolve({ ok: true, data: { lessons: {}, names: {} } });
      }
      if (request.kind === "domain.subjects") {
        return Promise.resolve({
          ok: true,
          data: [
            {
              id: "discrete",
              title: "离散数学",
              pages: 0,
              terms: 0,
              hasSummary: false,
              latest: null,
              courses: ["old-course"],
            },
          ],
        });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "测试里没有这项数据" });
    });
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    await waitFor(() => expect(skinMock.props?.sessionTitle).toBe("离散数学"));
  });
});

describe("App 接线：课程会话的课次", () => {
  it("还没点开始上课时，开场卡写 D9 就把 D9 交给 Shell", async () => {
    const client = await import("./core/client.js");
    vi.mocked(client.getSettings).mockResolvedValue({
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: "/sessions/domain.jsonl" },
    });
    chatMock.controller = {
      ...fakeController([domainMessage()]),
      preface: withActionMarker("开始今天的 CTM，今天这节：D9（排在 2026-12-23）。", "open", {
        slug: "ctm",
        title: "CTM",
      }),
    };
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    await waitFor(() => expect(skinMock.props?.sessionLesson).toBe("D9"));
  });
});

describe("App 接线：收完课，下课卡和「接着学」按钮用同一份下一节", () => {
  it("App 把 useNextLesson 的下一节同时给 Composer 和下课卡上下文", async () => {
    const client = await import("./core/client.js");
    vi.mocked(client.getSettings).mockResolvedValue({
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: "/sessions/domain.jsonl" },
    });
    const close = withActionMarker("今天学到这里", "close-finish");
    chatMock.controller = fakeController([
      { id: "u1", role: "user", markdown: close, streaming: false, toolCalls: [] },
      { id: "a1", role: "assistant", markdown: "补完了", streaming: false, toolCalls: [] },
    ]);
    const lesson = {
      id: "D9",
      date: "2026-12-25",
      plannedDate: "2026-12-25",
      kind: "new" as const,
      content: "第 9 课",
      material: "书",
      doneWhen: "复述",
      done: false,
    };
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "course.today") {
        return Promise.resolve({
          ok: true,
          data: [
            {
              slug: "ctm",
              title: "CTM",
              hasSchedule: true,
              archived: false,
              todayLesson: null,
              nextLesson: lesson,
              defaultLesson: lesson,
              upcoming: null,
              plannedToday: [],
              overdue: [],
            },
          ],
        });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "测试里没有这项数据" });
    });
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    await waitFor(() => expect(skinMock.nextLesson).toEqual({ id: "D9", date: "2026-12-25" }));
    const labels = (skinMock.composer?.lessonActions ?? []).map((action) => action.label);
    expect(labels).toContain(compactStrings.ahead("D9"));
  });
});

describe("App 接线：学习设定从 settings.learning 到界面", () => {
  it("settings.learning 经 Provider 交给皮肤里的 useLearning", async () => {
    const client = await import("./core/client.js");
    vi.mocked(client.getSettings).mockResolvedValue({
      ...DEFAULT_DESKTOP_SETTINGS,
      learning: { ahead: false, review: false },
    });
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    await waitFor(() => expect(skinMock.learning).toEqual({ ahead: false, review: false }));
  });
});
describe("App 接线：科目清单读完", () => {
  it("domain.subjects 读失败也当作读完，subjectsReady 是 true", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "domain.subjects") {
        return Promise.resolve({ ok: false, code: "script-failed", error: "没有 domain.mjs" });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "测试里没有这项数据" });
    });
    const { App } = await import("./App.js");
    await act(async () => {
      render(<App />);
    });
    await waitFor(() => expect(skinMock.props?.subjectsReady).toBe(true));
  });
});
