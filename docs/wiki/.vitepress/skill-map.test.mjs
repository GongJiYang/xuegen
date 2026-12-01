import test from "node:test";
import assert from "node:assert/strict";
import { parseFrontmatter, checkSkillMap, shorten } from "./skill-map.mjs";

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
      steps: [{ lane: "l1", name: "步骤", skills: ["a", "b"] }],
    },
  };
  assert.deepEqual(checkSkillMap(map, ["a", "b"]), []);
});

test("目录里有却没被任何一步用到会报出", () => {
  const map = {
    app: {
      lanes: ["l1"],
      steps: [{ lane: "l1", name: "步骤", skills: ["a"] }],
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
        { lane: "l1", name: "步骤一", skills: ["a"] },
        { lane: "l1", name: "步骤二", skills: ["zz"] },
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
      steps: [{ lane: "l2", name: "跑错道的步骤", skills: ["a"] }],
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
      steps: [{ lane: "l1", name: "步骤", skills: ["a"] }],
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
