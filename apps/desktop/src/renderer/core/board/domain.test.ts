import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import { splitActionMarker, withActionMarker } from "../chat/action-marker.js";
import { strings } from "../strings.js";
import {
  countEntries,
  domainAskMessage,
  domainOf,
  domainQuestion,
  domainSections,
  domainTabTitle,
  filterSections,
  findPage,
  freshGroupLabel,
  freshPages,
  neighbour,
} from "./domain.js";

const PAGE_PATH = "/v/wiki/knowledge/concepts/paradigm/closure.md";
const STORE_PATH = "/v/wiki/knowledge/concepts/paradigm/store.md";
const CLOSURE_TERM_PATH = "/v/wiki/knowledge/concepts/paradigm/closure.md#term";

function message(role: "user" | "assistant", markdown: string): ChatMessage {
  return { id: markdown, role, markdown, streaming: false, toolCalls: [] };
}

function term(partial: Partial<DomainTerm>): DomainTerm {
  return {
    term: "闭包",
    en: "closure",
    path: CLOSURE_TERM_PATH,
    page: "闭包与静态作用域",
    kind: "term",
    definition: null,
    ...partial,
  };
}

const PAGE_ONE = term({
  term: "闭包与静态作用域",
  en: "closure · static scoping",
  path: PAGE_PATH,
  kind: "page",
});
const PAGE_TWO = term({
  term: "单赋值存储",
  en: "single-assignment store",
  path: STORE_PATH,
  kind: "page",
  page: "单赋值存储",
});

function glossary(other: DomainTerm[] = []): DomainGlossary {
  return {
    subject: "paradigm",
    title: "编程范式",
    summary: null,
    groups: [
      {
        label: "CTM D2 · 11-14",
        course: "ctm",
        lesson: "D2",
        date: "2026-11-14",
        terms: [PAGE_ONE, term({})],
      },
      {
        label: "CTM D1 · 11-12",
        course: "ctm",
        lesson: "D1",
        date: "2026-11-12",
        terms: [PAGE_TWO],
      },
    ],
    other,
  };
}

describe("domainOf", () => {
  it("reads the subject from the first user message carrying a domain marker", () => {
    const messages = [
      message("assistant", "先说说你的计划。"),
      message(
        "user",
        withActionMarker("打开这个领域", "domain", { slug: "paradigm", title: "问 · 编程范式" }),
      ),
      message("user", withActionMarker("再来一个", "domain", { slug: "ctm", title: "问 · CTM" })),
    ];
    expect(domainOf(messages)).toEqual({ subject: "paradigm", title: "编程范式" });
  });

  it("returns null when no user message carries a domain marker", () => {
    const messages = [
      message("user", withActionMarker("开今天的课", "open", { slug: "ctm", title: "CTM" })),
      message("assistant", "好。"),
    ];
    expect(domainOf(messages)).toBeNull();
  });

  it("skips an earlier marker of another kind and reads the domain one", () => {
    const messages = [
      message("user", withActionMarker("开今天的课", "open", { slug: "ctm", title: "CTM" })),
      message("assistant", "好。"),
      message(
        "user",
        withActionMarker("打开这个领域", "domain", { slug: "paradigm", title: "问 · 编程范式" }),
      ),
    ];
    expect(domainOf(messages)?.subject).toBe("paradigm");
  });

  it("falls back to the marker title when it lacks the 问 · prefix", () => {
    const messages = [message("user", withActionMarker("打开", "domain", { slug: "ctm", title: "CTM" }))];
    expect(domainOf(messages)).toEqual({ subject: "ctm", title: "CTM" });
  });

  it("still reads the plain title out of an old marker that carries 「领域 · 」", () => {
    // Reopening a session written before 11-15: the tab and the 问法 must name the
    // subject once, never 「问 · 领域 · 编程范式」.
    const messages = [
      message("user", withActionMarker("打开这个领域", "domain", { slug: "paradigm", title: "领域 · 编程范式" })),
    ];
    expect(domainOf(messages)).toEqual({ subject: "paradigm", title: "编程范式" });
  });
});

describe("domainSections", () => {
  it("turns every group into a section in order, one section per group", () => {
    const sections = domainSections(glossary());
    expect(sections.map((section) => section.label)).toEqual(["CTM D2 · 11-14", "CTM D1 · 11-12"]);
    expect(sections[0]?.entries).toHaveLength(2);
  });

  it("appends an 其他 section when the glossary has ungrouped terms", () => {
    const sections = domainSections(glossary([term({ term: "Prolog 逻辑编程", path: "/v/wiki/x.md" })]));
    expect(sections.map((section) => section.label)).toEqual([
      "CTM D2 · 11-14",
      "CTM D1 · 11-12",
      strings.domain.otherGroup,
    ]);
    expect(sections[2]?.entries).toHaveLength(1);
  });
});

describe("filterSections", () => {
  it("keeps the term hit by its Chinese name and drops sections left empty", () => {
    const filtered = filterSections(domainSections(glossary()), "闭包");
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.entries.map((entry) => entry.term)).toEqual(["闭包与静态作用域", "闭包"]);
  });

  it("matches the English name regardless of case", () => {
    const filtered = filterSections(domainSections(glossary()), "STORE");
    expect(filtered.flatMap((section) => section.entries).map((entry) => entry.term)).toEqual(["单赋值存储"]);
  });

  it("returns the sections untouched for a blank query", () => {
    const sections = domainSections(glossary());
    expect(filterSections(sections, "   ")).toBe(sections);
  });

  it("yields no sections when nothing matches", () => {
    expect(filterSections(domainSections(glossary()), "monad")).toEqual([]);
  });
});

describe("countEntries", () => {
  it("sums every entry of every section", () => {
    expect(countEntries(domainSections(glossary()))).toBe(3);
    expect(countEntries(domainSections(glossary([term({ path: "/v/wiki/y.md" })])))).toBe(4);
  });

  it("is zero for no sections", () => {
    expect(countEntries([])).toBe(0);
  });
});

describe("domainAskMessage", () => {
  it("asks in 「科目」, not the sidebar word 「领域」", () => {
    expect(strings.domain.askPrefix("编程范式", "paradigm")).toContain("在「编程范式」科目（paradigm）里");
  });

  it("carries the domain marker with the subject as slug and the plain title", () => {
    const marker = splitActionMarker(domainAskMessage("paradigm", "编程范式", "闭包是什么"));
    expect(marker.action).toBe("domain");
    expect(marker.slug).toBe("paradigm");
    expect(marker.courseTitle).toBe("编程范式");
    expect(marker.body).toBe(strings.domain.askPrefix("编程范式", "paradigm") + "闭包是什么");
  });

  it("survives a round trip through domainOf", () => {
    const messages = [message("user", domainAskMessage("paradigm", "编程范式", "x"))];
    expect(domainOf(messages)).toEqual({ subject: "paradigm", title: "编程范式" });
  });

  it("still reads the plain title out of a marker that carries 「问 · 」", () => {
    const messages = [
      message(
        "user",
        withActionMarker("打开这个领域", "domain", { slug: "paradigm", title: "问 · 编程范式" }),
      ),
    ];
    expect(domainOf(messages)).toEqual({ subject: "paradigm", title: "编程范式" });
  });
});

describe("domainQuestion", () => {
  it("reads the user's own words back out of a 领域 question body", () => {
    const body = splitActionMarker(domainAskMessage("paradigm", "编程范式", "闭包是什么")).body;
    expect(domainQuestion(body, "paradigm", "编程范式")).toBe("闭包是什么");
  });

  it("still strips an old question written with the 领域 prefix", () => {
    const body = "/skill:domain 在「编程范式」领域（paradigm）里回答我下面这个问题：\n\n闭包是什么";
    expect(domainQuestion(body, "paradigm", "编程范式")).toBe("闭包是什么");
  });

  it("is null for body text that is not a wrapped 领域 question", () => {
    expect(domainQuestion("打开这个领域", "paradigm", "编程范式")).toBeNull();
  });

  it("is null without a subject", () => {
    const body = splitActionMarker(domainAskMessage("paradigm", "编程范式", "闭包是什么")).body;
    expect(domainQuestion(body, null, "编程范式")).toBeNull();
  });
});

describe("neighbour", () => {
  const sections = domainSections(glossary());

  it("walks forward and backward between pages, skipping term entries", () => {
    expect(neighbour(sections, PAGE_PATH, 1)?.path).toBe(STORE_PATH);
    expect(neighbour(sections, STORE_PATH, -1)?.path).toBe(PAGE_PATH);
  });

  it("returns null at both ends", () => {
    expect(neighbour(sections, PAGE_PATH, -1)).toBeNull();
    expect(neighbour(sections, STORE_PATH, 1)).toBeNull();
  });

  it("returns null for a path that is not in the filtered result", () => {
    expect(neighbour(filterSections(sections, "闭包"), STORE_PATH, 1)).toBeNull();
  });
});

describe("findPage", () => {
  const sections = domainSections(glossary());
  const target = "knowledge/concepts/paradigm/closure";

  it("finds the page a plain target names, with its section label", () => {
    expect(findPage(sections, target)).toEqual({ entry: PAGE_ONE, label: "CTM D2 · 11-14" });
  });

  it("accepts a `wiki/` prefix, a leading slash, a `.md` suffix and a `#…` fragment", () => {
    expect(findPage(sections, `wiki/${target}`)?.entry.path).toBe(PAGE_PATH);
    expect(findPage(sections, `/wiki/${target}.md`)?.entry.path).toBe(PAGE_PATH);
    expect(findPage(sections, `${target}.md#小节`)?.entry.path).toBe(PAGE_PATH);
  });

  it("accepts a percent-encoded target", () => {
    expect(findPage(sections, encodeURIComponent(target))?.entry.path).toBe(PAGE_PATH);
  });

  it("opens the page, not the `#term` entry, when the target carries a fragment", () => {
    expect(findPage(sections, `wiki/knowledge/concepts/paradigm/closure#term`)?.entry.kind).toBe("page");
  });

  it("returns null for a page the subject does not have", () => {
    expect(findPage(sections, "knowledge/concepts/paradigm/monad")).toBeNull();
  });

  it("returns null for a course page, which is not in the glossary", () => {
    expect(findPage(sections, "wiki/courses/ctm/2026-11-14")).toBeNull();
  });
});

describe("freshPages / freshGroupLabel / domainTabTitle", () => {
  it("counts the newest lesson's pages while it is inside the 7 days", () => {
    // 第 6 天：11-25 → 12-01。
    expect(freshPages({ date: "2026-11-25", pages: 3 }, "2026-12-01")).toBe(3);
    // 第 7 天：已经不算「新」。
    expect(freshPages({ date: "2026-11-24", pages: 3 }, "2026-12-01")).toBe(0);
  });

  it("is 0 for an empty lesson, no lesson at all, and a date in the future", () => {
    expect(freshPages({ date: "2026-11-30", pages: 0 }, "2026-12-01")).toBe(0);
    expect(freshPages(null, "2026-12-01")).toBe(0);
    expect(freshPages({ date: "2026-12-02", pages: 3 }, "2026-12-01")).toBe(0);
  });

  it("marks the newest glossary group only when it is inside the 7 days", () => {
    expect(freshGroupLabel(glossary(), "2026-11-15")).toBe("CTM D2 · 11-14");
    expect(freshGroupLabel(glossary(), "2026-12-01")).toBeNull();
    expect(freshGroupLabel({ ...glossary(), groups: [] }, "2026-11-15")).toBeNull();
  });

  it("titles a 问答 session 「问 · <科目>」 and keeps the fallback otherwise", () => {
    expect(domainTabTitle({ title: "离散数学" }, "CTM")).toBe(strings.domain.tabTitle("离散数学"));
    expect(domainTabTitle(null, "CTM")).toBe("CTM");
    expect(domainTabTitle(null, null)).toBeNull();
  });
});
