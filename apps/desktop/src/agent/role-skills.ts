/**
 * Which of the repository's twelve skills each session role loads, and the one
 * sentence that tells the model what this session is for (12-05), plus where
 * the vault is (12-07: without it 总控 guessed `wiki/` under the workspace).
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
  "plan-intake",
  "lecture-notes",
] as const;

/** The built-in skills each role loads (user-installed skills are always kept). */
export const ROLE_SKILLS: Record<SessionRole["kind"], readonly string[]> = {
  control: ["cycle-plan", "course", "course-board", "calendar", "reading", "wiki-save", "plan-intake"],
  course: ["course", "teach", "diagram", "wiki-save", "lecture-notes"],
  domain: ["domain", "diagram", "wiki-save"],
  free: ["teach", "reading", "diagram", "wiki-save", "article"],
  book: ["reading", "teach", "wiki-save"],
};

const builtin = new Set<string>(BUILTIN_SKILLS);

/** A predicate for `enabledSkillDirs` / `skillPaths`: keep a skill for this role. */
export function roleSkillFilter(role: SessionRole): (name: string) => boolean {
  const allowed = new Set(ROLE_SKILLS[role.kind]);
  return (name) => !builtin.has(name) || allowed.has(name);
}

/** The role sentence appended after `instructions.md`, plus where the vault is. */
export function rolePrompt(role: SessionRole, vaultRoot: string | null): string {
  return `${roleSentence(role)}\n\n${vaultSentence(vaultRoot)}`;
}

function roleSentence(role: SessionRole): string {
  switch (role.kind) {
    case "control":
      return "本会话是总控：只安排计划、看进度、改排期，不讲课；要学哪一节，请用户点科目名打开画布，在顶上点『学这节』。";
    case "course":
      return `本会话是课程会话（课程 ${role.slug}）：只讲这门课，按 course 技能开课、讲解、收课；要改计划请用户回总控。`;
    case "domain":
      return `本会话是领域会话（科目 ${role.subject}）：只回答这个科目里的问题，先查概念页、科目页和课程记录；库里没有的先说明再答。`;
    case "free":
      return "本会话是自由会话：按 teach 技能讲解，不写课程页、不改计划。";
    case "book":
      return `本会话是书的会话（书 ${role.slug}）：只按这本书回答，每个要点后标书内页码（如 p.22、pp.23–25）；书里没有的要明说是推断。代读、陪读、写要点照 reading 技能做；不讲课、不改课程页和排期。`;
  }
}

function vaultSentence(vaultRoot: string | null): string {
  if (vaultRoot === null) {
    return "还没有选学习库：用户问课程、进度、知识点时，告诉用户先在「技能与设置」里选好库，不要在工作目录里找。";
  }
  return `学习库在 ${vaultRoot}：课程页、周期页、科目页、概念页、书房都在那里，不在当前工作目录。查课程、进度、知识点一律到这个库里找（或按技能用脚本读），不要在工作目录里猜路径。`;
}
