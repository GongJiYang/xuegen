import { describe, expect, it } from "vitest";
import { conceptDetail } from "./detail.js";
import { CONCEPTS, structureFixture } from "./structure-fixture.js";

describe("conceptDetail", () => {
  it("给出详情卡的全部字段", () => {
    const detail = conceptDetail(structureFixture(), CONCEPTS.predicates);
    expect(detail).toEqual({
      title: "谓词与量词",
      path: "离散数学 › Ch3 量化命题 › §3.1 谓词与量词",
      definition: "谓词说的是对象有什么性质。",
      terms: [
        "谓词（predicate）",
        "定义域（domain）",
        "真值集合（truth set）",
        "全称量词（universal quantifier）",
        "反例（counterexample）",
        "存在量词（existential quantifier）",
        "空真（vacuous truth）",
      ],
      pages: "pp.61–90",
      learned: "D4 · 11-28",
      deps: [],
      usedBy: ["反证与逆否"],
      cards: "5 张（Anki）",
      pending: [],
    });
  });

  it("被用到按谁的双链里有它算", () => {
    const detail = conceptDetail(structureFixture(), CONCEPTS.compound);
    expect(detail?.usedBy).toEqual(["推理规则", "分情况证明", "反证与逆否"]);
    expect(detail?.pending).toEqual(["逆否的方向仍写反"]);
    expect(detail?.cards).toBe("3 张（Anki）");
  });

  it("依赖列标题，不列路径", () => {
    const detail = conceptDetail(structureFixture(), CONCEPTS.contrapositive);
    expect(detail?.deps).toEqual(["复合命题逻辑", "谓词与量词"]);
    expect(detail?.learned).toBeNull();
    expect(detail?.path).toBe("离散数学 › Ch4 证明方法 › §4.6 反证与逆否");
  });

  it("没有这个概念时给 null", () => {
    expect(conceptDetail(structureFixture(), "c-missing")).toBeNull();
  });
});
