import { describe, expect, it } from "vitest";
import { exercisePrompt, parseVerdict, runExercise, EXERCISE_TRANSCRIPT_CHARS } from "./exercise.js";
import type { ExerciseRequest } from "../shared/exercise.js";

const base: ExerciseRequest = {
  type: "exercise",
  requestId: "r1",
  kind: "hint",
  question: "什么是量词？",
};

describe("exercisePrompt", () => {
  it("includes the question for every kind", () => {
    const requests: ExerciseRequest[] = [
      { ...base, kind: "grade", answer: "所有" },
      { ...base, kind: "hint" },
      { ...base, kind: "followup", followup: "为什么？" },
    ];
    for (const request of requests) {
      expect(exercisePrompt(request, "transcript").user).toContain(request.question);
    }
  });

  it("includes the answer and the first-line instruction for grade", () => {
    const { user } = exercisePrompt({ ...base, kind: "grade", answer: "所有" }, "t");
    expect(user).toContain("所有");
    expect(user).toContain("第一行只写");
  });

  it("omits the prior section when prior is empty", () => {
    const { user } = exercisePrompt({ ...base, prior: "" }, "t");
    expect(user).not.toContain("这题之前的往来");
  });

  it("keeps only the last EXERCISE_TRANSCRIPT_CHARS of the transcript", () => {
    const long = "a".repeat(EXERCISE_TRANSCRIPT_CHARS) + "TAIL";
    const { user } = exercisePrompt(base, long);
    expect(user.endsWith("TAIL\n</对话记录>\n\n题目：什么是量词？\n\n学生要一个提示。用一句话给方向，不要给出答案。")).toBe(
      true,
    );
    expect(user).not.toContain("a".repeat(EXERCISE_TRANSCRIPT_CHARS + 1));
  });
});

describe("parseVerdict", () => {
  it("reads a right verdict and drops the first line", () => {
    expect(parseVerdict("对\n要点…")).toEqual({ verdict: "right", text: "要点…" });
  });

  it("reads a partial verdict with punctuation", () => {
    expect(parseVerdict("部分对。\n…")).toEqual({ verdict: "partial", text: "…" });
  });

  it("reads a wrong verdict with punctuation", () => {
    expect(parseVerdict("没对：\n…")).toEqual({ verdict: "wrong", text: "…" });
  });

  it("leaves text untouched when no verdict is recognized", () => {
    expect(parseVerdict("我觉得…")).toEqual({ text: "我觉得…" });
  });
});

describe("runExercise", () => {
  const deps = (complete: (systemPrompt: string, user: string) => Promise<string>) => ({
    transcript: () => "transcript",
    complete,
  });

  it("splits the verdict for grade", async () => {
    const reply = await runExercise({ ...base, kind: "grade", answer: "所有" }, deps(async () => "部分对\n量词对了"));
    expect(reply).toEqual({ type: "exercise-reply", requestId: "r1", ok: true, verdict: "partial", text: "量词对了" });
  });

  it("does not split a verdict for hint", async () => {
    const reply = await runExercise(base, deps(async () => "部分对\n量词对了"));
    expect(reply).toEqual({ type: "exercise-reply", requestId: "r1", ok: true, text: "部分对\n量词对了" });
  });

  it("reports a thrown error", async () => {
    const reply = await runExercise(base, deps(async () => Promise.reject(new Error("网络错误"))));
    expect(reply).toEqual({ type: "exercise-reply", requestId: "r1", ok: false, error: "网络错误" });
  });

  it("reports an empty response", async () => {
    const reply = await runExercise(base, deps(async () => "   "));
    expect(reply).toEqual({ type: "exercise-reply", requestId: "r1", ok: false, error: "模型没有返回内容" });
  });
});
