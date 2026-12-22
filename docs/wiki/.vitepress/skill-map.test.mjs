import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontmatter, checkSkillMap, shorten } from "./skill-map.mjs";
import skillData from "../skills.data.mjs";

function appStep(overrides = {}) {
  return {
    id: "a-step",
    lane: "l1",
    name: "步骤",
    by: "skill",
    trigger: "点了按钮",
    what: "做一件事",
    skills: ["a"],
    files: ["apps/desktop/src/agent/tool.ts"],
    writes: "",
    ...overrides,
  };
}

test("parseFrontmatter 读出 name 与 description", () => {
  const result = parseFrontmatter("---\nname: course\ndescription: 课程的状态\n---\n# x");
  assert.deepEqual(result, { name: "course", description: "课程的状态" });
});

test("没有 frontmatter 返回空对象", () => {
  assert.deepEqual(parseFrontmatter("# 标题\n正文"), {});
});

test("description 两边的成对引号去掉", () => {
  const result = parseFrontmatter('---\nname: a\ndescription: "a b"\n---\n');
  assert.equal(result.description, "a b");
});

test("用到的技能都在目录里时没有问题", () => {
  const map = {
    app: {
      lanes: ["l1"],
      steps: [appStep({ skills: ["a", "b"] })],
    },
  };
  assert.deepEqual(checkSkillMap(map, ["a", "b"]), []);
});

test("目录里有却没被任何一步用到会报出", () => {
  const map = {
    app: {
      lanes: ["l1"],
      steps: [appStep({ skills: ["a"] })],
    },
  };
  const problems = checkSkillMap(map, ["a", "c"]);
  assert.equal(problems.length, 1);
  assert.ok(problems[0].includes("c"));
  assert.ok(problems[0].includes("没有一步用到"));
});

test("步骤里写了目录里没有的技能会报出", () => {
  const map = {
    app: {
      lanes: ["l1"],
      steps: [
        appStep({ id: "step-1", name: "步骤一", skills: ["a"] }),
        appStep({ id: "step-2", name: "步骤二", skills: ["zz"] }),
      ],
    },
  };
  const problems = checkSkillMap(map, ["a"]);
  assert.equal(problems.length, 1);
  assert.ok(problems[0].includes("zz"));
  assert.ok(problems[0].includes("skills/ 里没有"));
});

test("步骤的道不在 lanes 里会报出步骤名", () => {
  const map = {
    app: {
      lanes: ["l1"],
      steps: [appStep({ lane: "l2", name: "跑错道的步骤" })],
    },
  };
  const problems = checkSkillMap(map, ["a"]);
  assert.equal(problems.length, 1);
  assert.ok(problems[0].includes("跑错道的步骤"));
});

test("开发时步骤里的技能必须在 dev.skills 里有说明", () => {
  const map = {
    app: {
      lanes: ["l1"],
      steps: [appStep({ skills: ["a"] })],
    },
    dev: {
      lanes: ["d1"],
      skills: { known: { description: "已知", where: "某处" } },
      steps: [{ lane: "d1", name: "开发步骤", skills: ["known", "missing"] }],
    },
  };
  const problems = checkSkillMap(map, ["a"]);
  assert.equal(problems.length, 1);
  assert.ok(problems[0].includes("missing"));
});

test("学根栏从 flow.json 读，步骤补 hint，另传出 by，skill-map.json 只剩 dev", () => {
  const here = fileURLToPath(new URL(".", import.meta.url));
  const raw = JSON.parse(readFileSync(join(here, "..", "skill-map.json"), "utf8"));
  assert.deepEqual(Object.keys(raw), ["dev"]);
  const loaded = skillData.load();
  assert.deepEqual(Object.keys(loaded.by).sort(), ["call", "script", "skill"]);
  assert.ok(loaded.map.app.lanes.length > 0);
  assert.ok(loaded.map.app.steps.length > 0);
  for (const step of loaded.map.app.steps) {
    assert.equal(step.hint, step.trigger);
  }
});

test("shorten 截到先出现的「；」，并把「；」换成「。」", () => {
  assert.equal(shorten("甲；乙。"), "甲。");
});

test("shorten 截到先出现的「。」", () => {
  assert.equal(shorten("甲。乙；"), "甲。");
});

test("shorten 没有「。；」且超过 60 字时取前 60 字加省略号", () => {
  const text = "字".repeat(70);
  assert.equal(shorten(text), "字".repeat(60) + "…");
});
