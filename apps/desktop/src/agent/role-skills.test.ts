/**
 * The role -> skill table and the role sentence appended to the system prompt.
 *
 * Only the twelve skills shipped in the repository are filtered; a skill the user
 * installs under `<home>/skills/` is kept for every role.
 */

import { describe, expect, it } from "vitest";
import { BUILTIN_SKILLS, ROLE_SKILLS, rolePrompt, roleSkillFilter } from "./role-skills.js";
import type { SessionRole } from "../shared/protocol.js";

function kept(role: SessionRole, names: readonly string[]): string[] {
  return names.filter(roleSkillFilter(role));
}

describe("roleSkillFilter", () => {
  it("loads only the 总控 skills for a control session", () => {
    expect(kept({ kind: "control" }, BUILTIN_SKILLS).sort()).toEqual(
      ["calendar", "course", "course-board", "cycle-plan", "plan-intake", "reading", "wiki-save"].sort(),
    );
  });

  it("loads only the course skills for a course session", () => {
    expect(kept({ kind: "course", slug: "ctm" }, BUILTIN_SKILLS).sort()).toEqual(
      ["course", "teach", "diagram", "wiki-save", "lecture-notes"].sort(),
    );
  });

  it("loads only the domain skills for a domain session", () => {
    expect(kept({ kind: "domain", subject: "discrete-math" }, BUILTIN_SKILLS).sort()).toEqual(
      ["diagram", "domain", "wiki-save"].sort(),
    );
  });

  it("loads only the free / 陪读 skills for a free session", () => {
    expect(kept({ kind: "free" }, BUILTIN_SKILLS).sort()).toEqual(
      ["article", "diagram", "reading", "teach", "wiki-save"].sort(),
    );
  });

  it("loads only the book skills for a book session", () => {
    expect(ROLE_SKILLS.book).toEqual(["reading", "teach", "wiki-save"]);
    expect(kept({ kind: "book", slug: "epp" }, ["reading", "teach", "wiki-save"])).toEqual([
      "reading",
      "teach",
      "wiki-save",
    ]);
  });

  it("keeps a user-installed skill for every role", () => {
    for (const role of [
      { kind: "control" },
      { kind: "course", slug: "ctm" },
      { kind: "domain", subject: "discrete-math" },
      { kind: "free" },
      { kind: "book", slug: "epp" },
    ] as const) {
      expect(roleSkillFilter(role)("my-own-skill")).toBe(true);
    }
  });
});

describe("roleSkillFilter — 书的会话", () => {
  it("allows reading / teach / wiki-save and refuses the rest", () => {
    const filter = roleSkillFilter({ kind: "book", slug: "epp" });
    for (const name of ["reading", "teach", "wiki-save"]) expect(filter(name), name).toBe(true);
    for (const name of ["course", "cycle-plan", "domain"]) expect(filter(name), name).toBe(false);
  });
});

describe("rolePrompt", () => {
  it("names the course slug in the course sentence", () => {
    expect(rolePrompt({ kind: "course", slug: "ctm" }, "/v")).toContain("ctm");
    expect(rolePrompt({ kind: "course", slug: "ctm" }, "/v")).toContain("课程会话");
  });

  it("names the book slug and page citation rule in the book sentence", () => {
    const prompt = rolePrompt({ kind: "book", slug: "epp" }, "/v");
    expect(prompt).toContain("epp");
    expect(prompt).toContain("书内页码");
    expect(prompt).toContain("/v");
  });

  it("names the subject in the domain sentence", () => {
    expect(rolePrompt({ kind: "domain", subject: "discrete-math" }, "/v")).toContain(
      "discrete-math",
    );
    expect(rolePrompt({ kind: "domain", subject: "discrete-math" }, "/v")).toContain("领域会话");
  });

  it("tells control it does not teach and free it does not write course pages", () => {
    expect(rolePrompt({ kind: "control" }, "/v")).toContain("不讲课");
    expect(rolePrompt({ kind: "free" }, "/v")).toContain("不写课程页");
  });

  it("points the control session at the vault root, not the working directory", () => {
    const prompt = rolePrompt({ kind: "control" }, "/tmp/vault");
    expect(prompt).toContain("/tmp/vault");
    expect(prompt).toContain("不在当前工作目录");
  });

  it("tells a session with no vault to have the user pick one", () => {
    const prompt = rolePrompt({ kind: "domain", subject: "discrete-math" }, null);
    expect(prompt).toContain("还没有选学习库");
    expect(prompt).not.toContain("undefined");
  });
});

describe("ROLE_SKILLS", () => {
  it("BUILTIN_SKILLS is the union of all role skill lists", () => {
    const union = new Set(Object.values(ROLE_SKILLS).flat());
    expect(new Set(BUILTIN_SKILLS)).toEqual(union);
    expect(BUILTIN_SKILLS).toHaveLength(12);
  });
});
