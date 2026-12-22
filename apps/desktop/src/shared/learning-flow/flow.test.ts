// @vitest-environment node
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { LEARNING_FLOW, parseFlow } from "./flow";

const root = fileURLToPath(new URL("../../../../../", import.meta.url));
const flow = LEARNING_FLOW;

function validStep(): Record<string, unknown> {
  return {
    id: "a-step",
    lane: "甲",
    name: "做一件事",
    by: "skill",
    trigger: "点了按钮",
    what: "把事做完",
    skills: [],
    files: [],
    writes: "",
  };
}

function validFlow(): Record<string, unknown> {
  return {
    lanes: ["甲"],
    by: {
      skill: { name: "学根做", note: "模型按技能做" },
      script: { name: "自动", note: "程序算，不花模型" },
      call: { name: "另问一次", note: "单独调用一次模型" },
    },
    steps: [validStep()],
  };
}

describe("学习流程数据", () => {
  it("id 唯一且是英文短横线格式", () => {
    const ids = flow.steps.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it("每条 lane 都在 lanes 里，且每条 lane 至少有一步", () => {
    const lanes = new Set(flow.lanes);
    for (const step of flow.steps) {
      expect(lanes.has(step.lane)).toBe(true);
    }
    for (const lane of flow.lanes) {
      expect(flow.steps.some((step) => step.lane === lane)).toBe(true);
    }
  });

  it("by 合法且三种都声明了名字和说明", () => {
    const byKeys = ["skill", "script", "call"];
    expect(Object.keys(flow.by).sort()).toEqual([...byKeys].sort());
    for (const entry of [flow.by.skill, flow.by.script, flow.by.call]) {
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.note.length).toBeGreaterThan(0);
    }
    for (const step of flow.steps) {
      expect(byKeys).toContain(step.by);
    }
  });

  it("每个 files 在仓库里存在", () => {
    for (const step of flow.steps) {
      for (const file of step.files) {
        expect(existsSync(join(root, file)), `${step.id}: ${file}`).toBe(true);
      }
    }
  });

  it("每个 skills 有 skills/<名>/SKILL.md，每个有 SKILL.md 的技能都被用到", () => {
    for (const step of flow.steps) {
      for (const skill of step.skills) {
        expect(existsSync(join(root, "skills", skill, "SKILL.md")), `${step.id}: ${skill}`).toBe(true);
      }
    }
    const allSkills = readdirSync(join(root, "skills"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => existsSync(join(root, "skills", name, "SKILL.md")));
    const used = new Set(flow.steps.flatMap((step) => step.skills));
    for (const skill of allSkills) {
      expect(used.has(skill), skill).toBe(true);
    }
  });

  it("script 步骤没有技能，call 步骤至少有一个 agent 文件", () => {
    for (const step of flow.steps) {
      if (step.by === "script") {
        expect(step.skills, step.id).toEqual([]);
      }
      if (step.by === "call") {
        expect(
          step.files.some((file) => file.startsWith("apps/desktop/src/agent/")),
          step.id,
        ).toBe(true);
      }
    }
  });

  it("给人看的字不含脚本名、路径和内部词", () => {
    const texts: string[] = [
      ...flow.lanes,
      ...Object.values(flow.by).flatMap((entry) => [entry.name, entry.note]),
      ...flow.steps.flatMap((step) => [step.name, step.trigger, step.what, step.writes]),
    ];
    for (const text of texts) {
      expect(text).not.toMatch(/\.mjs|\.ts|SKILL|\/skill:|[a-z]+_[a-z]+/);
    }
  });

  it("parseFlow 通过合法数据", () => {
    expect(parseFlow(validFlow()).steps).toHaveLength(1);
  });

  it("parseFlow 缺字段时抛错并带步骤 id", () => {
    const step = validStep();
    delete step.name;
    const value = validFlow();
    value.steps = [step];
    expect(() => parseFlow(value)).toThrow(/a-step/);
  });

  it("parseFlow 的 by 写错时抛错并带步骤 id", () => {
    const step = validStep();
    step.by = "magic";
    const value = validFlow();
    value.steps = [step];
    expect(() => parseFlow(value)).toThrow(/a-step/);
  });

  it("parseFlow 的 lane 不存在时抛错并带步骤 id", () => {
    const step = validStep();
    step.lane = "乙";
    const value = validFlow();
    value.steps = [step];
    expect(() => parseFlow(value)).toThrow(/a-step/);
  });

  it("parseFlow 的 id 重复时抛错并带步骤 id", () => {
    const value = validFlow();
    value.steps = [validStep(), validStep()];
    expect(() => parseFlow(value)).toThrow(/a-step/);
  });
});
