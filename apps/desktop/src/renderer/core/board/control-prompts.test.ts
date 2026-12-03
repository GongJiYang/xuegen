import { describe, expect, it } from "vitest";
import { strings } from "../strings.js";
import { splitActionMarker } from "../chat/action-marker.js";
import {
  addBookPrompt,
  askLessonPrompt,
  changeModePrompt,
  digestTodayPrompt,
  moveLessonPrompt,
  pausePrompt,
  resumePrompt,
  selfReportPrompt,
  setTargetPrompt,
  suggestBookSlug,
} from "./control-prompts.js";

const EPP = { slug: "epp", short: "Epp" };

describe("总控书房按钮发给总控的话", () => {
  it("代读 · 写今天的要点：话里含要点与书名", () => {
    const marked = splitActionMarker(digestTodayPrompt(EPP));
    expect(marked.action).toBe("ask");
    expect(marked.courseTitle).toBe("Epp 写今天的要点");
    expect(marked.body).toContain("写今天的要点");
    expect(marked.body).toContain("epp");
  });

  it("加书 · 自己读：一段 ≤ 20 页，带 mode: self 与 cards: off", () => {
    const marked = splitActionMarker(
      addBookPrompt({
        title: "Discrete Mathematics",
        slug: "epp",
        mode: "self",
        cards: "off",
        target: "2027-01-15",
      }),
    );
    expect(marked.action).toBe("ask");
    expect(marked.courseTitle).toBe("Discrete Mathematics");
    expect(marked.body).toContain("/skill:reading");
    expect(marked.body).toContain(".drafts/epp.md");
    expect(marked.body).toContain("自己读");
    expect(marked.body).toContain("pace: segments");
    expect(marked.body).toContain("mode: self");
    expect(marked.body).toContain("cards: off");
    expect(marked.body).toContain("target: 2027-01-15");
    expect(marked.body).not.toContain("slot: guided");
    expect(marked.body).not.toContain("≤ 10 页");
    expect(marked.body).not.toContain("先在聊天里");
  });

  it("加书 · 代读：话里含代读、mode: proxy、cards: on", () => {
    const marked = splitActionMarker(
      addBookPrompt({
        title: "SICP",
        slug: "sicp",
        mode: "proxy",
        cards: "on",
        target: null,
      }),
    );
    expect(marked.action).toBe("ask");
    expect(marked.body).toContain("代读");
    expect(marked.body).toContain("mode: proxy");
    expect(marked.body).toContain("cards: on");
    expect(marked.body).toContain("slot: free");
    expect(marked.body).not.toContain("slot: guided");
    expect(marked.body).not.toContain("/skill:course");
  });

  it("改读法 · 自读：slot: free、按目录切一段 ≤ 20 页，已读过的段不动", () => {
    const marked = splitActionMarker(changeModePrompt(EPP, "self"));
    expect(marked.action).toBe("ask");
    expect(marked.courseTitle).toBe("Epp");
    expect(marked.body).toContain("pace: segments");
    expect(marked.body).toContain("≤ 20 页");
    expect(marked.body).toContain("slot: free");
    expect(marked.body).toContain(strings.panel.askConfirm);
    expect(marked.body).toContain("别说这本书是哪天排的");
    expect(marked.body).not.toContain("讲后读");
    expect(marked.body).not.toContain("带读");
  });

  it("改读法 · 导读：slot: guided、limit: 45、一节一段", () => {
    const marked = splitActionMarker(changeModePrompt(EPP, "guide"));
    expect(marked.action).toBe("ask");
    expect(marked.courseTitle).toBe("Epp");
    expect(marked.body).toContain("slot: guided");
    expect(marked.body).toContain("limit: 45");
    expect(marked.body).toContain(strings.panel.askConfirm);
    expect(marked.body).toContain("别说这本书是哪天排的");
    expect(marked.body).not.toContain("讲后读");
    expect(marked.body).not.toContain("带读");
  });

  it("改读法 · 换个节奏：先问一周几天、一段多大，再改 days 与分段", () => {
    const marked = splitActionMarker(changeModePrompt(EPP, "pace"));
    expect(marked.action).toBe("ask");
    expect(marked.courseTitle).toBe("Epp");
    expect(marked.body).toContain("一周想读几天");
    expect(marked.body).toContain(strings.panel.askConfirm);
    expect(marked.body).toContain("别说这本书是哪天排的");
    expect(marked.body).not.toContain("讲后读");
    expect(marked.body).not.toContain("带读");
  });

  it("设目标：用 bookshelf.mjs target 设 / 清目标日期", () => {
    const set = splitActionMarker(setTargetPrompt(EPP, "2027-01-15"));
    expect(set.action).toBe("ask");
    expect(set.body).toContain("bookshelf.mjs target");
    expect(set.body).toContain("--date 2027-01-15");
    expect(set.body).toContain(strings.panel.askConfirm);
    const cleared = splitActionMarker(setTargetPrompt(EPP, null));
    expect(cleared.body).toContain("--clear");
  });

  it("暂停 / 恢复：用 bookshelf.mjs pause / resume，带读的书按 course 技能停 / 接着排", () => {
    const paused = splitActionMarker(pausePrompt(EPP));
    expect(paused.action).toBe("ask");
    expect(paused.courseTitle).toBe("Epp");
    expect(paused.body).toContain("bookshelf.mjs pause");
    expect(paused.body).toContain("带读");
    expect(paused.body).toContain("/skill:course");
    expect(paused.body).toContain(strings.panel.askConfirm);
    const resumed = splitActionMarker(resumePrompt(EPP));
    expect(resumed.action).toBe("ask");
    expect(resumed.body).toContain("bookshelf.mjs resume");
    expect(resumed.body).toContain(strings.panel.askConfirm);
  });
});

describe("lesson menu prompts", () => {
  const LESSON = { slug: "ctm", name: "CTM", id: "D3", content: "Ch3", date: "2026-11-24" };

  it("学过了：按 cycle-plan 直接勾掉，不再问一遍", () => {
    const marked = splitActionMarker(selfReportPrompt("ctm", "CTM", ["D1", "D2"]));
    expect(marked.action).toBe("ask");
    expect(marked.slug).toBe("ctm");
    expect(marked.courseTitle).toBe("CTM 学过了 D1、D2");
    expect(marked.body.startsWith("/skill:cycle-plan ")).toBe(true);
    expect(marked.body).toContain("D1、D2");
    expect(marked.body).toContain("学过了，直接勾掉");
    // 自报不再问一遍。
    expect(marked.body).not.toContain(strings.panel.askConfirm);
  });

  it("挪日子：按 course 技能先问挪到哪天，写之前先确认", () => {
    const marked = splitActionMarker(moveLessonPrompt(LESSON));
    expect(marked.action).toBe("ask");
    expect(marked.body.startsWith("/skill:course ")).toBe(true);
    expect(marked.body).toContain("2026-11-24");
    expect(marked.body).toContain(strings.panel.askConfirm);
    expect(marked.courseTitle).toBe("CTM D3 挪日子");
  });

  it("讲什么：只回答，不跑技能、不改文件", () => {
    const marked = splitActionMarker(askLessonPrompt(LESSON));
    expect(marked.action).toBe("ask");
    expect(marked.body.startsWith("/skill:")).toBe(false);
    expect(marked.body).toContain("不改任何文件");
    expect(marked.courseTitle).toBe("CTM D3 讲什么");
  });
});

describe("suggestBookSlug", () => {
  it("pasted epub path suggests the file's own name", () => {
    expect(
      suggestBookSlug("/Users/gjy/Library/Application Support/com.x/Books/abc/Models.epub"),
    ).toBe("models");
  });

  it("Windows pdf path suggests the file's own name", () => {
    expect(suggestBookSlug("C:\\Books\\Effective C.pdf")).toBe("effective-c");
  });

  it("drops paired brackets from a file name", () => {
    expect(
      suggestBookSlug(
        "Models Attract Women Through Honesty (Mark Manson) (z-library.sk, 1lib.sk).epub",
      ),
    ).toBe("models-attract-women-through-honesty");
  });

  it("falls back to book when nothing usable remains", () => {
    expect(suggestBookSlug("算法（第 4 版）")).toBe("book");
  });

  it("slugifies a plain title", () => {
    expect(suggestBookSlug("Effective C")).toBe("effective-c");
  });

  it("caps the slug at 40 characters without a trailing dash", () => {
    const slug = suggestBookSlug(
      "Structure and Interpretation of Computer Programs Second Edition",
    );
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith("-")).toBe(false);
  });
});
