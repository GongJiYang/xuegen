import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AgentToHostMessage, DesktopSettings, HostToAgentMessage, SessionRole } from "@shared/protocol.js";
import { DEFAULT_DESKTOP_SETTINGS } from "@shared/protocol.js";
import type { CourseSummary } from "@shared/data-protocol.js";
import type { ChatController } from "./core/chat/useChat.js";
import { useChat } from "./core/chat/useChat.js";
import {
  useActiveCourse,
  useCourseSessions,
  type CourseSessionActions,
} from "./core/board/use-course-sessions.js";
import type { CoursesResource } from "./core/board/use-courses.js";
import type { SettingsPatch } from "./core/settings/use-settings.js";
import { studyPrompt } from "./core/today.js";
import { Composer } from "./skins/bear/composer.js";
import * as client from "./core/client.js";

const MODEL = { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek V4" };
const COURSE_FILE = "/sessions/course-new.jsonl";
const CONTROL_FILE = "/sessions/control.jsonl";
const COURSE_ROLE: SessionRole = { kind: "course", slug: "ctm" };

const COURSE = {
  slug: "ctm",
  title: "CTM 7 周",
  weekLabel: "W3",
  week: { done: 0, total: 0, tasks: [] },
  overall: { done: 0, total: 0 },
  lastRecord: null,
  nextSession: "2.1",
  styleHint: null,
  archived: false,
  archivedOn: null,
} as CourseSummary;

let harness: { controller: ChatController; actions: CourseSessionActions } | null = null;

function readyCourses(value: CourseSummary[]): CoursesResource {
  return {
    state: { status: "ready", value },
    reload: vi.fn(),
    mutate: vi.fn(),
  } as unknown as CoursesResource;
}

function Harness({ courses }: { courses: CoursesResource }) {
  const [settings, setSettings] = useState<DesktopSettings>(DEFAULT_DESKTOP_SETTINGS);
  const update = (input: SettingsPatch) => {
    setSettings((current) => {
      const patch = typeof input === "function" ? input(current) : input;
      return { ...current, ...patch };
    });
  };
  const { activeCourse, openSessionFile, setActiveCourse, setOpenSessionFile } = useActiveCourse(settings);
  const controller = useChat();
  useEffect(() => {
    if (controller.sessionFile !== openSessionFile) setOpenSessionFile(controller.sessionFile);
  }, [controller.sessionFile, openSessionFile, setOpenSessionFile]);
  const actions = useCourseSessions(
    controller,
    settings,
    update,
    courses,
    null,
    activeCourse,
    setActiveCourse,
    () => undefined,
    null,
  );
  useEffect(() => {
    harness = { controller, actions };
  });
  return (
    <>
      {actions.intro !== null && (
        <div data-testid="intro">
          <span>{actions.intro.card.title}</span>
          {actions.intro.start !== null && actions.intro.start !== undefined && (
            <button type="button" disabled={actions.intro.start.disabled} onClick={actions.intro.start.run}>
              {actions.intro.start.label}
            </button>
          )}
        </div>
      )}
      <Composer
        streaming={controller.streaming}
        disabled={controller.disabled}
        onSend={controller.send}
        onStop={controller.stop}
        onRetract={controller.retract}
        restoreDraft={controller.retractedDraft}
        onRestoreDraftTaken={controller.takeRetractedDraft}
        commandsOpen={false}
        commandGroups={[]}
        commands={[]}
        selectedCommand={0}
        onSelectCommand={() => undefined}
        onRunCommand={() => undefined}
        onCloseCommands={() => undefined}
        onInput={() => undefined}
        focusRequest={0}
        lessonActions={[]}
      />
    </>
  );
}

function stateWith(sessionFile: string, sessionId: string, role: SessionRole) {
  return {
    cwd: "/tmp",
    model: MODEL,
    sessionFile,
    sessionId,
    role,
    streaming: false,
    queuedFollowUps: 0,
    thinkingLevel: null,
    thinkingLevels: [],
  };
}

function ready(sessionFile: string, sessionId: string, role: SessionRole): AgentToHostMessage {
  return { type: "ready", state: stateWith(sessionFile, sessionId, role), models: { models: [MODEL] } };
}

function setUp() {
  const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
  let listener: ((event: AgentToHostMessage) => void) | null = null;
  vi.spyOn(client, "subscribe").mockImplementation((next) => {
    listener = next;
    return () => {
      listener = null;
    };
  });
  render(<Harness courses={readyCourses([COURSE])} />);
  const emit = (event: AgentToHostMessage): void => listener?.(event);
  return { send, emit };
}

function openSessionRequestId(send: ReturnType<typeof vi.spyOn>): string {
  const messages = send.mock.calls.map(([message]) => message as HostToAgentMessage);
  for (const message of [...messages].reverse()) {
    if (message.type === "open-session") return message.requestId;
  }
  throw new Error("no open-session sent");
}

async function openUnsavedCourse(
  bridge: ReturnType<typeof setUp>,
): Promise<void> {
  await act(async () => {
    bridge.emit(ready(CONTROL_FILE, "S0", { kind: "control" }));
  });
  await act(async () => {
    harness?.actions.handleStudy(COURSE);
  });
  const requestId = openSessionRequestId(bridge.send);
  await act(async () => {
    bridge.emit(ready(COURSE_FILE, "S1", COURSE_ROLE));
    bridge.emit({ type: "history", messages: [] });
    bridge.emit({ type: "session-opened", requestId, sessionFile: COURSE_FILE });
    await Promise.resolve();
    await Promise.resolve();
  });
  await waitFor(() => expect(screen.getByTestId("intro")).toBeTruthy());
}

afterEach(() => {
  cleanup();
  harness = null;
  vi.restoreAllMocks();
});

describe("后台重启后回到刚才那个会话", () => {
  it("刚开的课没说过话，打了字后重启：还在这门课，字在，开场卡在，开始上课发得出去", async () => {
    const bridge = setUp();
    await openUnsavedCourse(bridge);
    expect(screen.getByRole("button", { name: "开始上课" })).toBeTruthy();

    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    await userEvent.type(field, "打好的字");
    expect(field.value).toBe("打好的字");

    await act(async () => {
      bridge.emit({ type: "agent-status", status: "restarting" });
      bridge.emit(ready(COURSE_FILE, "S2", COURSE_ROLE));
      bridge.emit({ type: "history", messages: [] });
      await Promise.resolve();
    });

    expect(screen.getByTestId("intro")).toBeTruthy();
    expect(field.value).toBe("打好的字");
    expect(harness?.controller.preface).not.toBeNull();

    bridge.send.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "开始上课" }));
    const prompt = bridge.send.mock.calls
      .map(([message]) => message as HostToAgentMessage)
      .filter((message) => message.type === "prompt")
      .at(-1);
    if (prompt === undefined || prompt.type !== "prompt") throw new Error("no prompt sent");
    expect(prompt.sessionId).toBe("S2");
    expect(prompt.text).toContain(studyPrompt(COURSE));
  });

  it("重启后到了别的会话：没有上一门课的开场卡和开始上课", async () => {
    const bridge = setUp();
    await openUnsavedCourse(bridge);
    expect(screen.getByRole("button", { name: "开始上课" })).toBeTruthy();

    await act(async () => {
      bridge.emit({ type: "agent-status", status: "restarting" });
      bridge.emit(ready(CONTROL_FILE, "S3", { kind: "control" }));
      bridge.emit({ type: "history", messages: [] });
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.queryByTestId("intro")).toBeNull());
    expect(screen.queryByRole("button", { name: "开始上课" })).toBeNull();
    expect(harness?.controller.preface).toBeNull();
  });
});
