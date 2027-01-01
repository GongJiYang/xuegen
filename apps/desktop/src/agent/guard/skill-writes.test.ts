import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { FilesystemPathEntry } from "@anthropic-ai/sandbox-runtime";
import type { SessionRole } from "../../shared/protocol.js";
import { BUILTIN_SKILLS, ROLE_SKILLS } from "../role-skills.js";
import { sandboxConfigFor } from "../sandbox/config.js";
import { within } from "./path.js";
import { decide } from "./roles.js";
import { rulePaths, withinAny, type CanonFn, type Roots } from "./vault-paths.js";

type SkillName = (typeof BUILTIN_SKILLS)[number];
type SkillPathKind = "write" | "tool" | "read";
type SkillEntry = readonly [path: string, kind: SkillPathKind, roles?: readonly SessionRole["kind"][]];

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const SKILLS_ROOT = join(REPO_ROOT, "skills");

const SKILL_PATHS: Record<SkillName, readonly SkillEntry[]> = {
  "cycle-plan": [
    ["clippings", "read"],
    ["raw", "read"],
    ["wiki/courses", "read"],
    ["wiki/cycles", "tool"],
    ["wiki/cycles/<x>.md", "tool"],
    ["wiki/cycles/route.md", "tool"],
    ["wiki/index.md", "write"],
    ["wiki/knowledge/flashcards", "read"],
    ["wiki/knowledge/sources", "write"],
    ["wiki/log.md", "write"],
    ["wiki/profile.md", "write"],
    ["wiki/prompts", "read"],
    ["wiki/subjects", "write"],
    ["wiki/subjects/<x>.md", "tool"],
    ["wiki/subjects.md", "write"],
  ],
  course: [
    ["clippings", "read"],
    ["raw", "read"],
    ["raw/books", "tool"],
    ["wiki", "read"],
    ["wiki/_generated/courses.html", "tool"],
    ["wiki/_generated/courses.md", "tool"],
    ["wiki/courses", "tool"],
    ["wiki/courses/<x>", "tool"],
    ["wiki/courses/<x>.md", "tool"],
    ["wiki/courses/<x>/<x>", "tool"],
    ["wiki/courses/<x>/records/<month>.md", "tool"],
    ["wiki/courses/<x>/snapshots/<date>-<n>.png", "tool"],
    ["wiki/courses/<x>/snapshots/<x>.png", "tool"],
    ["wiki/courses/mech-interp.md", "tool"],
    ["wiki/index.md", "tool"],
    ["wiki/knowledge/<x>/<x>", "tool"],
    ["wiki/knowledge/concepts/<x>", "tool"],
    ["wiki/knowledge/concepts/discrete-math", "tool"],
    ["wiki/knowledge/sources", "read"],
    ["wiki/log.md", "tool"],
    ["wiki/profile.md", "write", ["control"]],
    ["wiki/prompts/wiki/flashcard-rules.md", "read"],
    ["wiki/subjects/<x>.md", "tool"],
  ],
  "course-board": [
    ["raw", "read"],
    ["wiki/_generated/courses.html", "read"],
    ["wiki/_generated/courses.md", "read"],
    ["wiki/courses/<x>.md", "read"],
  ],
  calendar: [
    ["clippings", "read"],
    ["raw", "read"],
    ["wiki", "read"],
    ["wiki/calendar", "tool"],
    ["wiki/calendar/<date>.md", "tool"],
    ["wiki/courses", "read"],
    ["wiki/courses/<x>.md", "read"],
    ["wiki/log.md", "read"],
    ["wiki/prompts", "read"],
    ["wiki/shelf", "read"],
  ],
  reading: [
    ["raw/books", "tool"],
    ["raw/books/<x>.<x>", "tool"],
    ["raw/papers", "tool"],
    ["raw/papers/<x>.md", "tool"],
    ["wiki/knowledge/sources", "write"],
    ["wiki/knowledge/sources/<x>-<x>.md", "tool"],
    ["wiki/shelf/.drafts/<x>.md", "write"],
  ],
  "wiki-save": [
    ["wiki/canvases", "read"],
    ["wiki/index.md", "write"],
    ["wiki/knowledge/concepts/<x>", "write", ["free", "book"]],
    ["wiki/knowledge/concepts/<x>/<x>.md", "write", ["free", "book"]],
    ["wiki/knowledge/flashcards/<x>/<x>.md", "tool"],
    ["wiki/prompts/wiki/flashcard-rules.md", "read"],
  ],
  teach: [["wiki/profile.md", "read"]],
  diagram: [],
  domain: [
    ["raw", "read"],
    ["wiki/courses/<x>/records", "read"],
    ["wiki/knowledge/concepts/<x>", "read"],
    ["wiki/subjects/<x>.md", "read"],
  ],
  article: [["wiki/articles/<x>-<x>.md", "write"]],
  "plan-intake": [
    ["raw/books", "read"],
    ["raw/library/<x>", "read"],
    ["wiki/cycles", "read"],
    ["wiki/cycles/route.md", "tool"],
    ["wiki/plans/.drafts/<x>.json", "write", ["control"]],
    ["wiki/plans/.routes/<x>.json", "write", ["control"]],
    ["wiki/shelf", "read"],
    ["wiki/subjects/<x>.md", "tool"],
  ],
  "lecture-notes": [
    ["wiki/courses/<x>/lectures/<x>-<x>.md", "tool"],
    ["wiki/courses/<x>/lectures/raw/<x>-<x>.md", "read"],
  ],
};

const V = "/vault";
const W = "/home/learning";
const H = "/home/.xuegen";
const R = "/repo";
const roots: Roots = { vault: V, workspace: W, home: H, repo: R, temp: "/private/var/folders/x/T" };
const canon: CanonFn = (path: string): string => (path.startsWith("/") ? path : `${V}/${path}`);
const nothing = (): boolean => false;
const NARROW_BY_DESIGN: readonly ("cycles" | "clippings")[] = ["cycles", "clippings"];

const ROLES: Record<SessionRole["kind"], SessionRole> = {
  control: { kind: "control" },
  course: { kind: "course", slug: "sample-course" },
  domain: { kind: "domain", subject: "sample-subject" },
  free: { kind: "free" },
  book: { kind: "book", slug: "sample-book" },
};

function markdownFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...markdownFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(full);
    }
  }
  return files;
}

function extractPaths(text: string): string[] {
  const paths: string[] = [];
  for (const match of text.matchAll(/`([^`\n]+)`/g)) {
    const token = match[1] ?? "";
    if (/^(wiki|raw|clippings)\//.test(token)) paths.push(token);
  }
  return paths;
}

function normalizeSkillPath(raw: string): string {
  const withoutFragment = raw.split("#")[0] ?? "";
  const withoutSlash = withoutFragment.replace(/\/+$/, "");
  return withoutSlash
    .replace(/<[^>]*>/g, "<x>")
    .replace(/YYYY-MM-DD/g, "<date>")
    .replace(/YYYY-MM/g, "<month>")
    .replace(/YYYY/g, "<year>")
    .replace(/\{[^}]*\}/g, "<x>")
    .replace(/\*+/g, "<x>")
    .replace(/\bNN\b/g, "<n>")
    .replace(/\bcN\b/g, "<n>");
}

function skillTexts(skill: string, root: string = SKILLS_ROOT): string[] {
  return markdownFiles(join(root, skill)).map((file) => readFileSync(file, "utf8"));
}

function compareSkillText(
  skill: string,
  texts: readonly string[],
  declared: readonly SkillEntry[],
): { missing: string[]; stale: string[] } {
  const actual = new Set<string>();
  for (const text of texts) {
    for (const token of extractPaths(text)) actual.add(normalizeSkillPath(token));
  }
  const declaredPaths = new Set(declared.map(([path]) => path));
  return {
    missing: [...actual].filter((path) => !declaredPaths.has(path)).sort().map((path) => `${skill}: ${path}`),
    stale: [...declaredPaths].filter((path) => !actual.has(path)).sort().map((path) => `${skill}: ${path}`),
  };
}

function samplePath(path: string): string {
  return path
    .replace(/<date>/g, "2026-12-30")
    .replace(/<month>/g, "2026-12")
    .replace(/<year>/g, "2026")
    .replace(/<n>/g, "1")
    .replace(/<x>/g, "sample");
}

function pathsOf(list: readonly FilesystemPathEntry[]): string[] {
  return list.map((entry) => {
    if (typeof entry === "string") throw new Error(`not a literal entry: ${entry}`);
    return entry.path;
  });
}

function sandboxAllowsWrite(config: ReturnType<typeof sandboxConfigFor>, target: string): boolean {
  const allowed = pathsOf(config.filesystem.allowWrite).some((dir) => within(target, dir));
  const denied = pathsOf(config.filesystem.denyWrite).some((dir) => within(target, dir));
  return allowed && !denied;
}

describe("技能写法 — 路径表与技能原文", () => {
  for (const skill of BUILTIN_SKILLS) {
    it(`${skill} 的路径都登记在表里，表里的路径技能原文也还在`, () => {
      const result = compareSkillText(skill, skillTexts(skill), SKILL_PATHS[skill]);
      expect(result.missing, `技能里这些路径没在表里，请在 SKILL_PATHS 里标上`).toEqual([]);
      expect(result.stale, `表里这些路径技能里已经没有，请删掉`).toEqual([]);
    });
  }

  it("喂一段没登记过的假技能文字会报出来", () => {
    const result = compareSkillText(
      "fake-skill",
      ["写 `wiki/plans/.new/<slug>.json` 这一个文件"],
      [["wiki/plans/.drafts/<x>.json", "write"]],
    );
    expect(result.missing).toEqual(["fake-skill: wiki/plans/.new/<x>.json"]);
    expect(result.stale).toEqual(["fake-skill: wiki/plans/.drafts/<x>.json"]);
  });
});

describe("技能写法 — 直接写必须放行", () => {
  for (const skill of BUILTIN_SKILLS) {
    for (const [path, kind, restricted] of SKILL_PATHS[skill]) {
      if (kind !== "write") continue;
      it(`${skill} 写 ${path}`, () => {
        const loaded = (Object.keys(ROLE_SKILLS) as SessionRole["kind"][]).filter((name) =>
          ROLE_SKILLS[name].includes(skill),
        );
        const allowedRoles = restricted ?? loaded;
        for (const name of allowedRoles) {
          expect(loaded, `${skill} 没有加载到 ${name} 会话`).toContain(name);
        }
        const checkedRoles = allowedRoles.filter((name) => name !== "domain");
        const target = samplePath(path);
        const rules = rulePaths(roots, canon);
        const narrow = NARROW_BY_DESIGN.some((key) => withinAny(canon(target), rules[key]));
        for (const name of checkedRoles) {
          const role = ROLES[name];
          const decision = decide(role, "write", { path: target }, roots, canon, nothing);
          expect(decision.allow, `${skill} ${name} decide: ${decision.reason}`).toBe(true);
          if (!narrow) {
            const config = sandboxConfigFor(role, roots, canon);
            expect(sandboxAllowsWrite(config, canon(target)), `${skill} ${name} 沙盒该放行 ${target}`).toBe(true);
          }
        }
        if (restricted !== undefined) {
          const deniedRoles = loaded.filter((name) => name !== "domain" && !restricted.includes(name));
          for (const name of deniedRoles) {
            const decision = decide(ROLES[name], "write", { path: target }, roots, canon, nothing);
            expect(decision.allow, `${skill} ${name} 不在角色名单里，decide 应拒绝`).toBe(false);
          }
        }
      });
    }
  }
});
