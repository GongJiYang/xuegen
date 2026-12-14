import { describe, expect, it } from "vitest";
import { strings } from "../strings.js";
import { actionLabel, legacyCommandLabel, splitActionMarker, splitPreface, withActionMarker, withPreface } from "./action-marker.js";
import { splitStyleTag } from "./style-prefix.js";

describe("withActionMarker / splitActionMarker", () => {
  it("round-trips a marker without a course", () => {
    const text = withActionMarker("今天学到这里", "close");
    expect(text).toBe("今天学到这里\n⟦xuegen:close⟧");
    expect(splitActionMarker(text)).toEqual({ action: "close", slug: null, courseTitle: null, body: "今天学到这里" });
  });

  it("round-trips a marker with a course", () => {
    const text = withActionMarker("开始今天的课", "open", { slug: "epp", title: "离散数学（Epp, 5th ed）" });
    expect(text).toBe("开始今天的课\n⟦xuegen:open|epp|离散数学（Epp, 5th ed）⟧");
    expect(splitActionMarker(text)).toEqual({
      action: "open",
      slug: "epp",
      courseTitle: "离散数学（Epp, 5th ed）",
      body: "开始今天的课",
    });
  });

  it("returns the text unchanged when there is no marker", () => {
    expect(splitActionMarker("普通的一条消息")).toEqual({ action: null, slug: null, courseTitle: null, body: "普通的一条消息" });
  });

  it("returns the text unchanged for an unknown action", () => {
    const text = "消息\n⟦xuegen:teleport|a|b⟧";
    expect(splitActionMarker(text).action).toBeNull();
    expect(splitActionMarker(text).body).toBe(text);
  });

  it("does not match a marker that is not at the end", () => {
    const text = "⟦xuegen:close⟧\n后面的正文";
    expect(splitActionMarker(text).action).toBeNull();
    expect(splitActionMarker(text).body).toBe(text);
  });

  it("still splits after splitStyleTag on a /skill message with a style tag", () => {
    const text = withActionMarker("/skill:course [风格：细讲] 开始今天的课", "open", { slug: "epp", title: "离散" });
    const { body, styleTag } = splitStyleTag(text);
    expect(styleTag).toBe("细讲");
    const marked = splitActionMarker(body);
    expect(marked).toEqual({ action: "open", slug: "epp", courseTitle: "离散", body: "/skill:course 开始今天的课" });
  });

  it("recognizes a plan-accept marker with a slug and title", () => {
    const text = withActionMarker("接受课程草稿 sisper", "plan-accept", { slug: "sisper", title: "计算理论导引" });
    expect(text).toBe("接受课程草稿 sisper\n⟦xuegen:plan-accept|sisper|计算理论导引⟧");
    expect(splitActionMarker(text)).toEqual({
      action: "plan-accept",
      slug: "sisper",
      courseTitle: "计算理论导引",
      body: "接受课程草稿 sisper",
    });
  });

  it("recognizes the 画图 / 总结成文 / 存图 markers", () => {
    const draw = withActionMarker("画图正文", "draw", { slug: null, title: "概念关系图" });
    expect(draw).toBe("画图正文\n⟦xuegen:draw||概念关系图⟧");
    expect(splitActionMarker(draw)).toEqual({
      action: "draw",
      slug: null,
      courseTitle: "概念关系图",
      body: "画图正文",
    });
    expect(splitActionMarker(withActionMarker("文章正文", "article")).action).toBe("article");
    expect(splitActionMarker(withActionMarker("存图正文", "save-diagram")).action).toBe("save-diagram");
  });

  it("replaces pipe characters in the course title", () => {
    const text = withActionMarker("开课", "open", { slug: "epp", title: "A | B" });
    expect(text).toBe("开课\n⟦xuegen:open|epp|A   B⟧");
    expect(splitActionMarker(text).courseTitle).toBe("A   B");
  });

  it("recognizes the 下课 follow-up marker close-finish", () => {
    const text = withActionMarker("下课补完", "close-finish", { slug: "epp", title: "离散数学（Epp）" });
    expect(splitActionMarker(text)).toEqual({
      action: "close-finish",
      slug: "epp",
      courseTitle: "离散数学（Epp）",
      body: "下课补完",
    });
    expect(actionLabel("close-finish", null)).toBe("下课");
  });
});

describe("actionLabel", () => {
  it("names the action alone or with the course title", () => {
    expect(actionLabel("summary", null)).toBe(strings.actions.summary);
    expect(actionLabel("open", "离散数学（Epp, 5th ed）")).toBe("开今天的课 · 离散数学（Epp, 5th ed）");
  });

  it("names 画图 with the chosen type", () => {
    expect(actionLabel("draw", "概念关系图")).toBe("画图 · 概念关系图");
    expect(actionLabel("article", null)).toBe("写成文章");
    expect(actionLabel("save-diagram", "流程图")).toBe("图存进概念页 · 流程图");
  });
});

describe("the panel's own action names", () => {
  it("names 建课 / 周核实 / 剪藏 / 交给总控", () => {
    expect(actionLabel("new-course", null)).toBe(strings.actions["new-course"]);
    expect(actionLabel("verify", "CTM")).toBe(`${strings.actions.verify} · CTM`);
    expect(actionLabel("clip", null)).toBe(strings.actions.clip);
    expect(actionLabel("ask", "Epp")).toBe(`${strings.actions.ask} · Epp`);
  });
});

describe("legacyCommandLabel", () => {
  it("folds a pre-marker /skill command into a one-line label", () => {
    expect(legacyCommandLabel("/skill:course 新建课程…")).toBe("旧指令 · course");
  });

  it("returns null for ordinary text", () => {
    expect(legacyCommandLabel("今天讲了什么？")).toBeNull();
    expect(legacyCommandLabel("不是指令 /skill:course")).toBeNull();
  });

  it("names a bare /skill: prefix just 旧指令", () => {
    expect(legacyCommandLabel("/skill:")).toBe("旧指令");
    expect(legacyCommandLabel("/skill: 帮我做点什么")).toBe("旧指令");
  });
});

describe("withPreface / splitPreface", () => {
  const preface = withActionMarker("开始今天的课", "open", { slug: "epp", title: "离散数学" });

  it("round-trips a preface plus the user's words", () => {
    const text = withPreface(preface, "我先问个问题");
    expect(text).toBe(`${preface}\n\n我先问个问题`);
    expect(splitPreface(text)).toEqual({ preface, rest: "我先问个问题" });
  });

  it("returns no preface when there is none", () => {
    expect(splitPreface("普通的一条消息")).toEqual({ preface: null, rest: "普通的一条消息" });
  });

  it("treats a marker without the blank-line preface shape as no preface", () => {
    expect(splitPreface(`${preface}普通正文`)).toEqual({ preface: null, rest: `${preface}普通正文` });
  });

  it("keeps the user's own marked message as the rest", () => {
    const rest = withActionMarker("总结", "summary");
    const text = withPreface(preface, rest);
    expect(splitPreface(text)).toEqual({ preface, rest });
  });
});
