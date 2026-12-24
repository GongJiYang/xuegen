// @vitest-environment node
import { describe, expect, it } from "vitest";
import { LEARNING_FLOW } from "./flow.js";
import {
  LEARNING_OPTIONS,
  learningPreview,
  learningPrompt,
  learningValue,
  normalizeLearning,
  type LearningKey,
} from "./settings.js";

const ORDER: LearningKey[] = [
  "depth",
  "length",
  "points",
  "recall",
  "think",
  "review",
  "ahead",
  "autoLink",
  "afterRead",
  "offerCards",
  "cardCount",
  "weekly",
  "weeklyCount",
  "digest",
  "segmentPages",
  "dailyPages",
];

describe("LEARNING_OPTIONS", () => {
  it("按表顺序定义全部十六项", () => {
    expect(LEARNING_OPTIONS.map((option) => option.key)).toEqual(ORDER);
  });

  it("每项的 step 都是 flow.json 里存在的 id", () => {
    const ids = new Set(LEARNING_FLOW.steps.map((step) => step.id));
    for (const option of LEARNING_OPTIONS) {
      expect(ids.has(option.step), `${option.key}: ${option.step}`).toBe(true);
    }
  });

  it("分组只有讲课 / 收课与复习 / 读书", () => {
    const groups = new Set(LEARNING_OPTIONS.map((option) => option.group));
    expect(groups).toEqual(new Set(["讲课", "收课与复习", "读书"]));
  });

  it("页数项带范围、步长和默认值", () => {
    const segment = LEARNING_OPTIONS.find((option) => option.key === "segmentPages");
    const daily = LEARNING_OPTIONS.find((option) => option.key === "dailyPages");
    expect(segment).toMatchObject({ kind: "pages", min: 10, max: 40, increment: 5, default: 20 });
    expect(daily).toMatchObject({ kind: "pages", min: 10, max: 80, increment: 5, default: 30 });
  });

  it("选项文字和说明不含脚本名、路径或内部文件名", () => {
    const texts: string[] = [];
    for (const option of LEARNING_OPTIONS) {
      texts.push(option.title, option.note);
      if (option.kind === "choice") {
        for (const item of option.options) texts.push(item.label, item.say);
      } else if (option.kind === "toggle" && option.say !== undefined) {
        texts.push(option.say);
      }
    }
    for (const text of texts) {
      expect(text).not.toMatch(/\.mjs|\.ts|SKILL|desktop\.json|\/skill:/);
    }
  });
});

describe("normalizeLearning", () => {
  it("非对象一律当空", () => {
    expect(normalizeLearning(null)).toEqual({});
    expect(normalizeLearning([])).toEqual({});
    expect(normalizeLearning("depth")).toEqual({});
    expect(normalizeLearning(7)).toEqual({});
  });

  it("丢掉不认识的 key", () => {
    expect(normalizeLearning({ bogus: true, depth: "deep" })).toEqual({ depth: "deep" });
  });

  it("丢掉类型不对的值", () => {
    expect(
      normalizeLearning({
        depth: 2,
        recall: "false",
        afterRead: 1,
        segmentPages: "25",
        dailyPages: true,
      }),
    ).toEqual({});
  });

  it("丢掉不在选项里的档位", () => {
    expect(normalizeLearning({ depth: "deepest", points: "many", cardCount: "all" })).toEqual({
      points: "many",
    });
  });

  it("页数越界或不是整数都丢掉，边界值保留", () => {
    expect(
      normalizeLearning({
        segmentPages: 9,
        dailyPages: 9,
      }),
    ).toEqual({});
    expect(normalizeLearning({ segmentPages: 41, dailyPages: 81 })).toEqual({});
    expect(normalizeLearning({ segmentPages: 10.5, dailyPages: 30.5 })).toEqual({});
    expect(normalizeLearning({ segmentPages: 10, dailyPages: 80 })).toEqual({
      segmentPages: 10,
      dailyPages: 80,
    });
    expect(normalizeLearning({ segmentPages: 40, dailyPages: 10 })).toEqual({
      segmentPages: 40,
      dailyPages: 10,
    });
  });

  it("等于默认值的项不存", () => {
    expect(
      normalizeLearning({
        depth: "standard",
        length: "standard",
        points: "standard",
        recall: true,
        think: true,
        review: true,
        ahead: true,
        autoLink: true,
        afterRead: false,
        offerCards: true,
        cardCount: "standard",
        weekly: true,
        weeklyCount: "standard",
        digest: "standard",
        segmentPages: 20,
        dailyPages: 30,
      }),
    ).toEqual({});
  });

  it("只保留和默认不同的项", () => {
    expect(
      normalizeLearning({
        depth: "deep",
        length: "short",
        points: "few",
        recall: false,
        think: false,
        review: false,
        ahead: false,
        autoLink: false,
        afterRead: true,
        offerCards: false,
        cardCount: "few",
        weekly: false,
        weeklyCount: "many",
        digest: "long",
        segmentPages: 35,
        dailyPages: 45,
      }),
    ).toEqual({
      depth: "deep",
      length: "short",
      points: "few",
      recall: false,
      think: false,
      review: false,
      ahead: false,
      autoLink: false,
      afterRead: true,
      offerCards: false,
      cardCount: "few",
      weekly: false,
      weeklyCount: "many",
      digest: "long",
      segmentPages: 35,
      dailyPages: 45,
    });
  });
});

describe("learningValue", () => {
  it("没写就是默认值", () => {
    const settings = normalizeLearning({});
    expect(learningValue(settings, "depth")).toBe("standard");
    expect(learningValue(settings, "recall")).toBe(true);
    expect(learningValue(settings, "afterRead")).toBe(false);
    expect(learningValue(settings, "segmentPages")).toBe(20);
    expect(learningValue(settings, "dailyPages")).toBe(30);
  });

  it("写了就用写进去的值", () => {
    const settings = normalizeLearning({ depth: "plain", recall: false, dailyPages: 50 });
    expect(learningValue(settings, "depth")).toBe("plain");
    expect(learningValue(settings, "recall")).toBe(false);
    expect(learningValue(settings, "dailyPages")).toBe(50);
  });
});

describe("learningPrompt", () => {
  const header = "用户的学习设定（优先于技能里的默认做法；用户当场说的、这一科的「讲解偏好」更优先）：";

  it("没改设定时返回 null", () => {
    const settings = normalizeLearning({});
    for (const role of ["course", "control", "book", "free", "domain"] as const) {
      expect(learningPrompt(settings, role), role).toBeNull();
    }
  });

  it("只收集这个角色该听到的话，按表顺序", () => {
    const settings = normalizeLearning({
      depth: "deep",
      length: "short",
      points: "few",
      recall: false,
      think: false,
      afterRead: true,
      offerCards: false,
      cardCount: "few",
      weekly: false,
      digest: "long",
      segmentPages: 25,
      dailyPages: 40,
    });
    expect(learningPrompt(settings, "course")).toBe(
      [
        header,
        "- 讲解往深里走：补上推导、边界情况和反例。",
        "- 每节讲得精简，只讲主线。",
        "- 今日要点写 3–5 条。",
        "- 开课不出回忆题，直接开讲。",
        "- 学习卡不带小题（不填 check）。",
        "- 收课时把今天讲到的原书页写进课后读。",
        "- 收课后不提议做卡。",
        "- 一节课做 3–6 张卡。",
        "- 不安排周核实，也不提醒。",
      ].join("\n"),
    );
    expect(learningPrompt(settings, "free")).toBe(
      [
        header,
        "- 讲解往深里走：补上推导、边界情况和反例。",
        "- 每节讲得精简，只讲主线。",
        "- 一节课做 3–6 张卡。",
      ].join("\n"),
    );
    expect(learningPrompt(settings, "book")).toBe(
      [
        header,
        "- 讲解往深里走：补上推导、边界情况和反例。",
        "- 代读要点写详细，每栏展开讲。",
        "- 自己读的书一段最多 25 页。",
        "- 书房每天合计最多 40 页。",
      ].join("\n"),
    );
    expect(learningPrompt(settings, "control")).toBe(
      [
        header,
        "- 不安排周核实，也不提醒。",
        "- 代读要点写详细，每栏展开讲。",
        "- 自己读的书一段最多 25 页。",
        "- 书房每天合计最多 40 页。",
      ].join("\n"),
    );
    expect(learningPrompt(settings, "domain")).toBeNull();
  });

  it("周核实关掉时不说周核实出几道题；收课后提议做卡关掉时仍说做几张卡", () => {
    const weeklyOff = normalizeLearning({ weekly: false, weeklyCount: "few" });
    expect(learningPrompt(weeklyOff, "course")).toBe(`${header}\n- 不安排周核实，也不提醒。`);
    const cardsOff = normalizeLearning({ offerCards: false, cardCount: "many" });
    expect(learningPrompt(cardsOff, "course")).toBe(
      `${header}\n- 收课后不提议做卡。\n- 一节课做 10–20 张卡。`,
    );
  });

  it("自动对照原书和预先写好下一节不说", () => {
    const settings = normalizeLearning({ review: false, ahead: false });
    expect(learningPrompt(settings, "course")).toBeNull();
    expect(learningPrompt(settings, "free")).toBeNull();
  });

  it("页数默认值不写进提示，改了才说实际值", () => {
    const changed = normalizeLearning({ segmentPages: 15, dailyPages: 55 });
    expect(learningPrompt(changed, "book")).toBe(
      [
        header,
        "- 自己读的书一段最多 15 页。",
        "- 书房每天合计最多 55 页。",
      ].join("\n"),
    );
  });
});

describe("learningPreview", () => {
  const header = "用户的学习设定（优先于技能里的默认做法；用户当场说的、这一科的「讲解偏好」更优先）：";

  it("没改会影响讲课的设定时返回 null", () => {
    expect(learningPreview(normalizeLearning({}))).toBeNull();
    expect(learningPreview(normalizeLearning({ review: false, ahead: false }))).toBeNull();
  });

  it("不分角色，按表顺序列出所有会说的话", () => {
    const settings = normalizeLearning({
      depth: "deep",
      afterRead: true,
      weeklyCount: "many",
      digest: "long",
      segmentPages: 25,
      dailyPages: 40,
    });
    expect(learningPreview(settings)).toBe(
      [
        header,
        "- 讲解往深里走：补上推导、边界情况和反例。",
        "- 收课时把今天讲到的原书页写进课后读。",
        "- 周核实出 4–5 道题。",
        "- 代读要点写详细，每栏展开讲。",
        "- 自己读的书一段最多 25 页。",
        "- 书房每天合计最多 40 页。",
      ].join("\n"),
    );
  });

  it("周核实关着时不列周核实出几道题", () => {
    const settings = normalizeLearning({ weekly: false, weeklyCount: "few", offerCards: false, cardCount: "many" });
    expect(learningPreview(settings)).toBe(
      [
        header,
        "- 收课后不提议做卡。",
        "- 一节课做 10–20 张卡。",
        "- 不安排周核实，也不提醒。",
      ].join("\n"),
    );
  });
});
