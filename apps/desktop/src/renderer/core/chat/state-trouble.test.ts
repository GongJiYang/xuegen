import { describe, expect, it } from "vitest";
import { initialChatState, type ChatState } from "./chat-reducer.js";
import { MODEL_ERROR_SUMMARIES } from "./model-error.js";
import { troubleFor } from "./state-trouble.js";
import { troubleStrings } from "./trouble-strings.js";

const MODEL = { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek V4" };

function state(over: Partial<ChatState> = {}): ChatState {
  return {
    ...initialChatState,
    agentStatus: "ready",
    models: [MODEL],
    session: {
      cwd: "/x",
      model: MODEL,
      sessionFile: null,
      sessionId: null,
      streaming: false,
      queuedFollowUps: 0,
      thinkingLevel: null,
      thinkingLevels: [],
      role: { kind: "free" },
    },
    ...over,
  };
}

describe("troubleFor", () => {
  it("shows repeated exits as stopped with the note, detail and restart button", () => {
    const trouble = troubleFor(state({ fatal: { error: "agent 进程反复退出，已停止自动重启。", gaveUp: true } }));
    expect(trouble).toMatchObject({
      tone: "error",
      text: troubleStrings.stoppedRepeated,
      subtext: troubleStrings.stoppedNote,
      detail: "agent 进程反复退出，已停止自动重启。",
      aboveInput: true,
      buttons: [{ kind: "restart", label: troubleStrings.restart, primary: true }],
    });
  });

  it("uses the gaveUp marker instead of guessing from the error wording", () => {
    expect(troubleFor(state({ fatal: { error: "boom", gaveUp: true } }))?.text).toBe(troubleStrings.stoppedRepeated);
    expect(
      troubleFor(state({ fatal: { error: "agent 进程反复退出，已停止自动重启。", gaveUp: false } }))?.text,
    ).toBe(troubleStrings.stopped);
  });

  it("shows another fatal or stopped agent as stopped with a restart button", () => {
    expect(troubleFor(state({ fatal: { error: "boom", gaveUp: false } }))).toMatchObject({
      text: troubleStrings.stopped,
      detail: "boom",
      subtext: troubleStrings.stoppedNote,
      buttons: [{ kind: "restart", label: troubleStrings.restart, primary: true }],
    });
    expect(troubleFor(state({ agentStatus: "stopped" }))).toMatchObject({
      text: troubleStrings.stopped,
      subtext: troubleStrings.stoppedNote,
      buttons: [{ kind: "restart", label: troubleStrings.restart, primary: true }],
    });
    expect(troubleFor(state({ agentStatus: "stopped" }))?.detail).toBeUndefined();
  });

  it("treats crashed alone as restarting and starting with a spinner", () => {
    for (const agentStatus of ["restarting", "crashed"] as const) {
      const trouble = troubleFor(state({ agentStatus }));
      expect(trouble).toMatchObject({ tone: "info", text: troubleStrings.restarting, busy: true });
    }
    expect(troubleFor(state({ agentStatus: "starting" }))).toMatchObject({
      tone: "info",
      text: troubleStrings.starting,
      busy: true,
    });
  });

  it("shows the no-model trouble only after the empty model list arrived", () => {
    expect(troubleFor(state({ models: [], modelsReason: null }))).toBeNull();
    expect(troubleFor(state({ models: [], modelsReason: "No models available" }))).toMatchObject({
      tone: "error",
      text: troubleStrings.noModels,
      aboveInput: true,
      buttons: [{ kind: "keys", label: troubleStrings.fillKeys, primary: true }],
    });
  });

  it("names the current model in the swapped notice", () => {
    expect(troubleFor(state({ swapped: true }))).toMatchObject({
      tone: "info",
      text: "上次用的模型现在用不了，已经换成 DeepSeek V4",
      aboveInput: true,
      buttons: [
        { kind: "model", label: "换个模型" },
        { kind: "dismiss", label: "知道了" },
      ],
    });
  });

  it("keeps self-written Chinese errors as they are", () => {
    const busy = "已有 4 个会话在回答，等一个答完再发。";
    expect(troubleFor(state({ errors: [busy] }))).toMatchObject({
      tone: "error",
      text: busy,
      aboveInput: true,
      buttons: [{ kind: "dismiss", label: "关闭" }],
    });
    expect(troubleFor(state({ errors: [busy] }))?.detail).toBeUndefined();
    expect(troubleFor(state({ errors: ["发送失败：模型不可用"] }))?.text).toBe("发送失败：模型不可用");
    expect(troubleFor(state({ errors: ["发送失败：模型不可用"] }))?.detail).toBeUndefined();
  });

  it("moves an upstream English tail after the first colon into the detail", () => {
    const compaction = troubleFor(state({ errors: ["压缩失败：429 {\"message\":\"rate limit\"}"] }));
    expect(compaction).toMatchObject({
      tone: "error",
      text: "压缩失败",
      detail: "429 {\"message\":\"rate limit\"}",
      aboveInput: true,
      buttons: [{ kind: "dismiss", label: "关闭" }],
    });
    expect(troubleFor(state({ errors: ["压缩失败：Request was aborted"] }))).toMatchObject({
      text: "压缩失败",
      detail: "Request was aborted",
    });
  });

  it("translates recognised upstream errors and hides unrecognised English behind 这次没做成", () => {
    const rate = troubleFor(state({ errors: ["429 Too Many Requests"] }));
    expect(rate).toMatchObject({
      text: MODEL_ERROR_SUMMARIES.rate,
      detail: "429 Too Many Requests",
    });
    const other = troubleFor(state({ errors: ["model returned an unexpected stop reason"] }));
    expect(other).toMatchObject({
      text: troubleStrings.operationFailed,
      detail: "model returned an unexpected stop reason",
    });
  });

  it("uses the last visible error", () => {
    expect(
      troubleFor(state({ errors: ["boom", "已有 4 个会话在回答，等一个答完再发。"] }))?.text,
    ).toBe("已有 4 个会话在回答，等一个答完再发。");
  });

  it("ignores a user stop and an error already shown at the end of the answer", () => {
    expect(troubleFor(state({ errors: ["已中止"] }))).toBeNull();
    expect(
      troubleFor(
        state({
          errors: ["401 invalid x-api-key"],
          messages: [
            {
              id: "a1",
              role: "assistant",
              markdown: "",
              streaming: false,
              toolCalls: [],
              errorMessage: "401 invalid x-api-key",
            },
          ],
        }),
      ),
    ).toBeNull();
  });

  it("takes the first of the five cases when two are true at once", () => {
    const cases: { expected: string; apply: (value: ChatState) => ChatState }[] = [
      {
        expected: troubleStrings.stoppedRepeated,
        apply: (value) => ({ ...value, fatal: { error: "agent 进程反复退出，已停止自动重启。", gaveUp: true } }),
      },
      { expected: troubleStrings.restarting, apply: (value) => ({ ...value, agentStatus: "restarting" }) },
      {
        expected: troubleStrings.noModels,
        apply: (value) => ({ ...value, models: [], modelsReason: "No models available" }),
      },
      { expected: "上次用的模型现在用不了，已经换成 DeepSeek V4", apply: (value) => ({ ...value, swapped: true }) },
      {
        expected: "已有 4 个会话在回答，等一个答完再发。",
        apply: (value) => ({ ...value, errors: ["已有 4 个会话在回答，等一个答完再发。"] }),
      },
    ];
    for (let first = 0; first < cases.length; first += 1) {
      for (let second = first + 1; second < cases.length; second += 1) {
        const a = cases[first];
        const b = cases[second];
        if (a === undefined || b === undefined) continue;
        const both = b.apply(a.apply(state()));
        expect(troubleFor(both)?.text, `${first} vs ${second}`).toBe(a.expected);
      }
    }
  });
});
