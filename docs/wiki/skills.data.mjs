import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontmatter, checkSkillMap, shorten } from "./.vitepress/skill-map.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const skillsDir = join(root, "skills");
const flowPath = join(root, "apps", "desktop", "src", "shared", "learning-flow", "flow.json");

function listScripts(dir) {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".mjs") && !name.endsWith(".test.mjs"))
    .sort();
}

function loadSkills() {
  if (!existsSync(skillsDir)) return [];
  return readdirSync(skillsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => existsSync(join(skillsDir, name, "SKILL.md")))
    .sort()
    .map((name) => {
      const dir = join(skillsDir, name);
      const text = readFileSync(join(dir, "SKILL.md"), "utf8");
      const frontmatter = parseFrontmatter(text);
      return {
        name,
        description: shorten(frontmatter.description ?? ""),
        scripts: listScripts(dir),
      };
    });
}

export default {
  watch: [
    "../../skills/*/SKILL.md",
    "./skill-map.json",
    "../../apps/desktop/src/shared/learning-flow/flow.json",
  ],
  load() {
    const skills = loadSkills();
    const flow = JSON.parse(readFileSync(flowPath, "utf8"));
    const config = JSON.parse(readFileSync(join(here, "skill-map.json"), "utf8"));
    const map = {
      app: {
        lanes: flow.lanes,
        steps: flow.steps.map((step) => ({ ...step, hint: step.trigger })),
      },
      ...config,
    };
    const problems = checkSkillMap(map, skills.map((skill) => skill.name));
    if (problems.length > 0) {
      throw new Error("技能地图：\n" + problems.join("\n"));
    }
    return { skills, map, by: flow.by };
  },
};
