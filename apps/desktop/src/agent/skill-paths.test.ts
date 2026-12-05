/**
 * `skill-paths.ts`: the skills a session loads must exclude the ones the user
 * switched off in the panel (`desktop.json` `disabledSkills`), not merely hide
 * them from the `/` menu. `readDisabledSkills` treats a missing or broken file
 * as "nothing disabled"; `enabledSkillDirs` only yields directories that hold
 * a SKILL.md. The last test loads through the real `DefaultResourceLoader` so
 * the filtering is proven end to end, like `session.ts` wires it.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { enabledSkillDirs, readDisabledSkills } from "./skill-paths.js";

let root: string;
let home: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "xuegen-skill-paths-"));
  home = join(root, "home");
  mkdirSync(home, { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function skillDir(parent: string, name: string): string {
  const dir = join(parent, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: test skill\n---\n`);
  return dir;
}

describe("readDisabledSkills", () => {
  it("returns [] when desktop.json does not exist", () => {
    expect(readDisabledSkills(home)).toEqual([]);
  });

  it("keeps only the string entries of disabledSkills", () => {
    writeFileSync(join(home, "desktop.json"), JSON.stringify({ disabledSkills: ["diagram", 3, "x"] }));
    expect(readDisabledSkills(home)).toEqual(["diagram", "x"]);
  });

  it("returns [] when the field is not a string array", () => {
    writeFileSync(join(home, "desktop.json"), JSON.stringify({ disabledSkills: "diagram" }));
    expect(readDisabledSkills(home)).toEqual([]);
  });

  it("returns [] on invalid JSON", () => {
    writeFileSync(join(home, "desktop.json"), "{not json");
    expect(readDisabledSkills(home)).toEqual([]);
  });
});

describe("enabledSkillDirs", () => {
  function fixtureRoot(): string {
    const skills = join(root, "skills");
    skillDir(skills, "a");
    skillDir(skills, "b");
    mkdirSync(join(skills, "c"), { recursive: true });
    writeFileSync(join(skills, "d.txt"), "not a skill\n");
    return skills;
  }

  it("lists only subdirectories that contain SKILL.md, sorted by name", () => {
    const skills = fixtureRoot();
    expect(enabledSkillDirs(skills, [])).toEqual([join(skills, "a"), join(skills, "b")]);
  });

  it("excludes disabled directory names", () => {
    const skills = fixtureRoot();
    expect(enabledSkillDirs(skills, ["b"])).toEqual([join(skills, "a")]);
  });

  it("keeps only the directories the keep predicate accepts", () => {
    const skills = fixtureRoot();
    expect(enabledSkillDirs(skills, [], (name) => name !== "b")).toEqual([join(skills, "a")]);
  });

  it("applies disabled and keep together", () => {
    const skills = fixtureRoot();
    expect(enabledSkillDirs(skills, ["a"], (name) => name !== "b")).toEqual([]);
    expect(enabledSkillDirs(skills, ["a"], () => true)).toEqual([join(skills, "b")]);
  });

  it("returns [] when the root does not exist", () => {
    expect(enabledSkillDirs(join(root, "missing"), [])).toEqual([]);
  });

  it("loads only the enabled dirs through the real DefaultResourceLoader", async () => {
    const skills = fixtureRoot();
    // Pi captures agent paths when its modules load; point them at the
    // temporary home before importing so the real `~/.xuegen` is never read.
    process.env.PI_CODING_AGENT_DIR = home;
    const { DefaultResourceLoader } = await import("@earendil-works/pi-coding-agent");
    const loader = new DefaultResourceLoader({
      cwd: root,
      agentDir: home,
      noExtensions: true,
      noSkills: true,
      noPromptTemplates: true,
      noThemes: true,
      noContextFiles: true,
      additionalSkillPaths: enabledSkillDirs(skills, ["b"]),
    });
    await loader.reload();
    expect(loader.getSkills().skills.map((skill) => skill.name)).toEqual(["a"]);
  });
});
