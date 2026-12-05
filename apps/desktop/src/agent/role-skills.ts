/**
 * Which of the repository's ten skills each session role loads, and the one
 * sentence that tells the model what this session is for (12-05).
 *
 * A skill the user installs under `<home>/skills/` is not in this table and is
 * loaded for every role; `disabledSkills` still applies on top.
 */

import type { SessionRole } from "../shared/protocol.js";

/** The skills shipped in the repository `skills/` directory. */
export const BUILTIN_SKILLS = [
  "cycle-plan",
  "course",
  "course-board",
  "calendar",
  "reading",
  "wiki-save",
  "teach",
  "diagram",
  "domain",
  "article",
] as const;

/** The built-in skills each role loads (user-installed skills are always kept). */
export const ROLE_SKILLS: Record<SessionRole["kind"], readonly string[]> = {
  control: ["cycle-plan", "course", "course-board", "calendar", "reading", "wiki-save"],
  course: ["course", "teach", "diagram", "wiki-save"],
  domain: ["domain", "diagram", "wiki-save"],
  free: ["teach", "reading", "diagram", "wiki-save", "article"],
};

const builtin = new Set<string>(BUILTIN_SKILLS);

/** A predicate for `enabledSkillDirs` / `skillPaths`: keep a skill for this role. */
export function roleSkillFilter(role: SessionRole): (name: string) => boolean {
  const allowed = new Set(ROLE_SKILLS[role.kind]);
  return (name) => !builtin.has(name) || allowed.has(name);
}

/** The role sentence appended after `instructions.md`. */
export function rolePrompt(role: SessionRole): string {
  switch (role.kind) {
    case "control":
      return "本会话是总控：只安排计划、看进度、改排期，不讲课；要上课请用户点侧栏里的课。";
    case "course":
      return `本会话是课程会话（课程 ${role.slug}）：只讲这门课，按 course 技能开课、讲解、收课；要改计划请用户回总控。`;
    case "domain":
      return `本会话是领域会话（科目 ${role.subject}）：只回答这个科目里的问题，先查概念页、科目页和课程记录；库里没有的先说明再答。`;
    case "free":
      return "本会话是自由会话：按 teach 技能讲解，不写课程页、不改计划。";
  }
}
