import { afterEach, describe, expect, it } from "vitest";
import type { CalendarDay, CourseSummary } from "@shared/data-protocol.js";
import { now, resumePoint, resumePrompt, setTodayOverride, studyPrompt, todayKey, todayPlanItems } from "./today.js";
import { dateKey } from "./board/use-calendar.js";
import { isoDate } from "./format.js";
import { splitActionMarker, type ActionKind } from "./chat/action-marker.js";

/** A prompt's visible body plus the action marker it folds to. */
function marked(text: string | null): { body: string; action: ActionKind | null; slug: string | null; courseTitle: string | null } {
  const parts = splitActionMarker(text ?? "");
  return { body: parts.body, action: parts.action, slug: parts.slug, courseTitle: parts.courseTitle };
}

function course(partial: Partial<CourseSummary> & { slug: string; title: string }): CourseSummary {
  return {
    weekLabel: null,
    week: { done: 0, total: 0, tasks: [] },
    overall: { done: 0, total: 0 },
    lastRecord: null,
    nextSession: null,
    styleHint: null,
    archived: false,
    archivedOn: null,
    ...partial,
  };
}

describe("resumePoint", () => {
  it("returns null when no course has a record", () => {
    expect(resumePoint([course({ slug: "a", title: "A" })])).toBeNull();
  });

  it("picks the course with the newest record", () => {
    const older = course({
      slug: "old",
      title: "Old",
      lastRecord: { date: "2026-10-16", seq: "01" },
      nextSession: "1.3",
    });
    const newer = course({
      slug: "new",
      title: "New",
      lastRecord: { date: "2026-11-03", seq: "02" },
      nextSession: "Erlang",
    });
    const resume = resumePoint([older, newer]);
    expect(resume?.course.slug).toBe("new");
    expect(resume?.nextSession).toBe("Erlang");
  });

  it("breaks a same-date tie toward a course with a next session", () => {
    const without = course({ slug: "a", title: "A", lastRecord: { date: "2026-11-03", seq: "01" } });
    const withNext = course({
      slug: "b",
      title: "B",
      lastRecord: { date: "2026-11-03", seq: "01" },
      nextSession: "下一步",
    });
    expect(resumePoint([without, withNext])?.course.slug).toBe("b");
  });
});

describe("prompts", () => {
  it("builds the resume prompt with and without a next session", () => {
    const withNext = resumePoint([
      course({ slug: "a", title: "CTM", lastRecord: { date: "2026-11-03", seq: "01" }, nextSession: "1.3" }),
    ]);
    expect(withNext && marked(resumePrompt(withNext))).toEqual({
      body: "继续 CTM，从下次起点开始：1.3。讲课方式：文章式（课程文件：wiki/courses/a.md，下次起点以此为准，不必先列目录或读看板）",
      action: "resume",
      slug: "a",
      courseTitle: "CTM",
    });

    const noNext = resumePoint([
      course({ slug: "a", title: "CTM", lastRecord: { date: "2026-11-03", seq: "01" } }),
    ]);
    expect(noNext && marked(resumePrompt(noNext)).body).toBe(
      "继续 CTM，从下次起点开始。讲课方式：文章式（课程文件：wiki/courses/a.md，下次起点以此为准，不必先列目录或读看板）",
    );
  });

  it("builds the study prompt", () => {
    expect(marked(studyPrompt(course({ slug: "a", title: "CTM", nextSession: "1.3" })))).toEqual({
      body: "开始今天的 CTM，下次起点：1.3。讲课方式：文章式（课程文件：wiki/courses/a.md，下次起点以此为准，不必先列目录或读看板）",
      action: "open",
      slug: "a",
      courseTitle: "CTM",
    });
    expect(marked(studyPrompt(course({ slug: "a", title: "CTM" }))).body).toBe(
      "开始今天的 CTM。讲课方式：文章式（课程文件：wiki/courses/a.md，下次起点以此为准，不必先列目录或读看板）",
    );
  });

  it("#492：有 course.today 的今天这节时，课次与日期用它，Next Session 只当「开场要补的事」", () => {
    const next = {
      id: "L3",
      date: "2026-11-17",
      plannedDate: "2026-11-17",
      kind: "new" as const,
      content: "Ch4 §4.1：关系式编程",
      material: "书",
      doneWhen: "能复述",
      done: false,
    };
    expect(marked(studyPrompt(course({ slug: "a", title: "CTM", nextSession: "12-17 第 3 讲" }), next)).body).toBe(
      "开始今天的 CTM，今天这节：L3（排在 2026-11-17）。开场要补的事：12-17 第 3 讲。讲课方式：文章式（课程文件：wiki/courses/a.md，下次起点以此为准，不必先列目录或读看板）",
    );
    const resume = resumePoint([
      course({ slug: "a", title: "CTM", lastRecord: { date: "2026-11-03", seq: "01" }, nextSession: "12-17 第 3 讲" }),
    ]);
    expect(resume && marked(resumePrompt(resume, next)).body).toBe(
      "继续 CTM，从 L3（排在 2026-11-17） 开始。开场要补的事：12-17 第 3 讲。讲课方式：文章式（课程文件：wiki/courses/a.md，下次起点以此为准，不必先列目录或读看板）",
    );
  });

  it("#562：开了别的节时，传空的 nextSession 就不附「开场要补的事」", () => {
    const next = {
      id: "L3",
      date: "2026-11-17",
      plannedDate: "2026-11-17",
      kind: "new" as const,
      content: "Ch4 §4.1：关系式编程",
      material: "书",
      doneWhen: "能复述",
      done: false,
    };
    expect(marked(studyPrompt(course({ slug: "a", title: "CTM", nextSession: "先补上一节" }), next, null)).body).toBe(
      "开始今天的 CTM，今天这节：L3（排在 2026-11-17）。讲课方式：文章式（课程文件：wiki/courses/a.md，下次起点以此为准，不必先列目录或读看板）",
    );
    const resume = resumePoint([
      course({ slug: "a", title: "CTM", lastRecord: { date: "2026-11-03", seq: "01" }, nextSession: "先补上一节" }),
    ]);
    expect(resume && marked(resumePrompt(resume, next, null)).body).toBe(
      "继续 CTM，从 L3（排在 2026-11-17） 开始。讲课方式：文章式（课程文件：wiki/courses/a.md，下次起点以此为准，不必先列目录或读看板）",
    );
  });

  it("下次起点以「。」结尾时不重复句号", () => {
    const resume = resumePoint([
      course({ slug: "a", title: "CTM", lastRecord: { date: "2026-11-03", seq: "01" }, nextSession: "读完 §2。" }),
    ]);
    const resumeBody = resume && marked(resumePrompt(resume)).body;
    expect(resumeBody).toContain("从下次起点开始：读完 §2。讲课方式：文章式");
    expect(resumeBody).not.toContain("。。");
    const studyBody = marked(studyPrompt(course({ slug: "a", title: "CTM", nextSession: "读完 §2。" }))).body;
    expect(studyBody).not.toContain("。。");
  });

  it("names the course file's absolute path and vault root when known", () => {
    expect(marked(studyPrompt(course({ slug: "a", title: "CTM", file: "/Users/x/V/wiki/courses/a.md" }))).body).toBe(
      "开始今天的 CTM。讲课方式：文章式（课程文件：/Users/x/V/wiki/courses/a.md；库根：/Users/x/V。下次起点以此为准，不必先找库、列目录或读看板）",
    );
    expect(marked(studyPrompt(course({ slug: "a", title: "CTM", file: "/elsewhere/a.md" }))).body).toBe(
      "开始今天的 CTM。讲课方式：文章式（课程文件：wiki/courses/a.md，下次起点以此为准，不必先列目录或读看板）",
    );
  });
});

describe("now / todayKey", () => {
  afterEach(() => setTodayOverride(null));

  it("without an override matches the real clock", () => {
    setTodayOverride(null);
    expect(todayKey()).toBe(dateKey(new Date()));
    expect(Math.abs(now().getTime() - Date.now())).toBeLessThan(1000);
  });

  it("pins the date to the override but keeps the real time-of-day", () => {
    setTodayOverride("2026-02-03");
    const real = new Date();
    const pinned = now();
    expect(isoDate(pinned)).toBe("2026-02-03");
    expect(todayKey()).toBe("2026-02-03");
    expect(pinned.getHours()).toBe(real.getHours());
    expect(pinned.getMinutes()).toBe(real.getMinutes());
  });
});

describe("todayPlanItems", () => {
  const day: CalendarDay = {
    records: [{ course: "ctm", heading: "2026-11-03-01" }],
    plans: [{ course: "ctm", label: "W1 计划" }],
    readingDue: [{ slug: "x", title: "一篇文章" }],
    log: [],
    note: null,
  };

  it("combines records, plans, and reading due with course titles", () => {
    const items = todayPlanItems(day, { ctm: "CTM 7 周" });
    expect(items).toHaveLength(3);
    expect(items[0]).toEqual({ kind: "record", label: "CTM 7 周", detail: "2026-11-03-01" });
    expect(items[1]).toEqual({ kind: "plan", label: "CTM 7 周", detail: "W1 计划" });
    expect(items[2]).toEqual({ kind: "reading", label: "一篇文章", detail: "一篇文章" });
  });

  it("falls back to the slug when the course title is unknown", () => {
    expect(todayPlanItems(day, {})[0]?.label).toBe("ctm");
  });

  it("returns an empty list for a missing day", () => {
    expect(todayPlanItems(undefined, {})).toEqual([]);
  });
});
