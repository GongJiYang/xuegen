import { describe, expect, it } from "vitest";
import {
  classifyCompletion,
  hasTodayRecordHeading,
  jjCloseCommit,
  learningRecordSection,
  pageUnchanged,
  promptMentions,
  summarize,
  type RunLike,
} from "./checks.js";

const COURSE = [
  "# 离散数学",
  "",
  "## Learning Record",
  "",
  "### 2026-11-11-01",
  "",
  "- 完成：D4",
  "",
  "## 计划表",
  "",
  "| D5 | 2026-11-16 |",
  "",
].join("\n");

/** The same course with a record inserted at the end of Learning Record. */
function withRecord(line: string): string {
  return COURSE.replace(
    "\n## 计划表",
    `\n### 2026-12-09-01\n\n${line}\n\n## 计划表`,
  );
}

describe("learningRecordSection", () => {
  it("只取 Learning Record 到下一个二级标题之间的内容", () => {
    const section = learningRecordSection(COURSE);
    expect(section).toContain("完成：D4");
    expect(section).not.toContain("计划表");
  });

  it("没有 Learning Record 时返回空串", () => {
    expect(learningRecordSection("# 没有记录\n")).toBe("");
  });
});

describe("hasTodayRecordHeading", () => {
  it("今天多了一个 ### 日期-序号 小标题就算过", () => {
    const after = withRecord("- 完成：D5");
    expect(hasTodayRecordHeading(learningRecordSection(after), "2026-12-09").pass).toBe(true);
  });

  it("没有今天的标题就不过", () => {
    expect(hasTodayRecordHeading(learningRecordSection(COURSE), "2026-12-09").pass).toBe(false);
  });
});

describe("classifyCompletion", () => {
  it("写明完成 D5", () => {
    const block = learningRecordSection(withRecord("- 完成：D5"));
    expect(classifyCompletion(block, "2026-12-09", "D5").kind).toBe("complete");
  });

  it("写明没过关（未 / 没 + D5）也算流程走通", () => {
    const block = learningRecordSection(withRecord("- 未完成 D5：等价律还列不全"));
    expect(classifyCompletion(block, "2026-12-09", "D5").kind).toBe("not-pass");
  });

  it("两种都没有就不过", () => {
    const block = learningRecordSection(withRecord("- 聊了聊复习"));
    expect(classifyCompletion(block, "2026-12-09", "D5").kind).toBe("none");
  });
});

describe("pageUnchanged", () => {
  it("内容相同算过", () => {
    expect(pageUnchanged(COURSE, COURSE).pass).toBe(true);
  });

  it("内容变了就不过", () => {
    expect(pageUnchanged(COURSE, `${COURSE}\n新内容`).pass).toBe(false);
  });
});

describe("promptMentions", () => {
  it("回答里出现课次号或标题就算过", () => {
    expect(promptMentions("今天补 D5 逻辑等价", ["D5", "逻辑等价"]).pass).toBe(true);
  });

  it("都没出现就不过", () => {
    expect(promptMentions("今天休息", ["D5", "逻辑等价"]).pass).toBe(false);
  });
});

describe("jjCloseCommit", () => {
  it("jj 描述以「收课」开头算过", () => {
    expect(jjCloseCommit("收课 discrete-math-epp 2026-12-09\n").pass).toBe(true);
  });

  it("没有收课提交就不过", () => {
    expect(jjCloseCommit("评测起点\n").pass).toBe(false);
  });
});

function run(patch: Partial<RunLike> & { record?: RunLike["record"] }): RunLike {
  return {
    timedOut: patch.timedOut ?? false,
    record:
      patch.record === undefined
        ? {
            start: "2026-12-09T00:00:00.000Z",
            durationMs: 1000,
            session: "s",
            role: "course:discrete-math-epp",
            model: "p/m",
            llmCalls: 2,
            tokens: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0, total: 15 },
            tools: { read: 1, course_close: 2 },
            toolErrors: 0,
            skills: ["course", "teach"],
            retries: 0,
            outcome: "ok",
          }
        : patch.record,
  };
}

describe("summarize", () => {
  it("合并多轮的工具、技能、token 与 outcome", () => {
    const summary = summarize([run({}), run({})]);
    expect(summary.outcomes).toEqual(["ok", "ok"]);
    expect(summary.timedOut).toBe(false);
    expect(summary.tools).toEqual({ read: 2, course_close: 4 });
    expect(summary.skills).toEqual(["course", "teach"]);
    expect(summary.tokens).toBe(30);
    expect(summary.llmCalls).toBe(4);
    expect(summary.durationMs).toBe(2000);
  });

  it("超时或某轮非 ok 时能看出来", () => {
    const error = run({
      record: {
        start: "2026-12-09T00:00:00.000Z",
        durationMs: 1,
        session: "s",
        role: "free",
        model: "p/m",
        llmCalls: 0,
        tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        tools: {},
        toolErrors: 0,
        skills: [],
        retries: 0,
        outcome: "error",
      },
    });
    const summary = summarize([error, { record: null, timedOut: true }]);
    expect(summary.outcomes).toEqual(["error"]);
    expect(summary.timedOut).toBe(true);
  });
});
