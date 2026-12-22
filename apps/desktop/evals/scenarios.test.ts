import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { EvalEnv } from "./harness.js";
import { checkOpenLesson, coursePath } from "./scenarios.js";

const tempDirs: string[] = [];

function tempEnv(courseText: string): EvalEnv {
  const root = mkdtempSync(join(tmpdir(), "xuegen-eval-test-"));
  tempDirs.push(root);
  const vault = join(root, "vault");
  mkdirSync(join(vault, "wiki", "courses"), { recursive: true });
  const env: EvalEnv = {
    root,
    home: join(root, "home"),
    vault,
    workspace: join(root, "workspace"),
    today: "2026-12-10",
  };
  writeFileSync(coursePath(env), courseText);
  return env;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function lessonMentionCheck(env: EvalEnv, answer: string, turnText: string): boolean {
  const outcome = checkOpenLesson(env, "课程页内容", {
    record: null,
    answer,
    turnText,
    timedOut: false,
  });
  const check = outcome.checks.find((item) => item.name === "回答点到本节");
  if (!check) throw new Error("缺少「回答点到本节」检查");
  return check.pass;
}

describe("checkOpenLesson 回答点到本节", () => {
  it("整轮文字里有 D5 逻辑等价、最后一条只说卡片已发，也算过", () => {
    const env = tempEnv("课程页内容");
    const answer = "第 1、2 张卡已发到课上";
    const turnText = `今天讲 D5 逻辑等价。\n\n${answer}`;
    expect(lessonMentionCheck(env, answer, turnText)).toBe(true);
  });

  it("整轮文字和最后一条都没有 D5 或逻辑等价就不过", () => {
    const env = tempEnv("课程页内容");
    const answer = "第 1、2 张卡已发到课上";
    expect(lessonMentionCheck(env, answer, answer)).toBe(false);
  });
});
