import type {
  SubjectStructure,
  SubjectStructureChapter,
  SubjectStructureConcept,
  SubjectStructureSection,
} from "@shared/subject-structure.js";

export const CONCEPTS = {
  vars: "c-vars",
  compound: "c-compound",
  rules: "c-rules",
  predicates: "c-predicates",
  direct: "c-direct",
  cases: "c-cases",
  contrapositive: "c-contrapositive",
} as const;

function section(
  label: string,
  title: string,
  titleZh: string | null,
  state: SubjectStructureSection["state"],
  concepts: string[],
  lesson: { id: string; date: string } | null = null,
  plan: string[] = [],
): SubjectStructureSection {
  return {
    label,
    title,
    titleZh,
    state,
    lessons: lesson === null ? [] : [{ id: lesson.id, date: lesson.date, done: state === "done" }],
    plan,
    concepts,
  };
}

function chapter(
  label: string,
  title: string,
  titleZh: string | null,
  state: SubjectStructureChapter["state"],
  sections: SubjectStructureSection[],
): SubjectStructureChapter {
  return { label, title, titleZh, state, sections };
}

function concept(
  title: string,
  definition: string | null,
  overrides: Partial<SubjectStructureConcept> = {},
): SubjectStructureConcept {
  return {
    title,
    definition,
    pages: null,
    learned: null,
    terms: [],
    cards: 0,
    pending: [],
    deps: [],
    ...overrides,
  };
}

export function structureFixture(): SubjectStructure {
  return {
    subject: { id: "discrete-math", title: "离散数学" },
    course: { slug: "discrete-math-epp", title: "离散数学（Epp, 5th ed）", book: "Epp" },
    today: {
      lesson: "D7",
      date: "2026-12-14",
      content: "Ch4 §4.5–4.6：分情况证明、反证与逆否",
      plan: ["分情况证明", "反证与逆否"],
      done: false,
    },
    chapters: [
      chapter("Ch1", "数学语言", null, "done", [
        section("§1.1", "Variables", "变量", "done", [CONCEPTS.vars], { id: "D1", date: "2026-11-20" }),
      ]),
      chapter("Ch2", "复合命题逻辑", null, "done", [
        section("§2.3", "Valid Arguments", "有效论证", "done", [CONCEPTS.compound, CONCEPTS.rules], {
          id: "D2",
          date: "2026-11-22",
        }),
      ]),
      chapter("Ch3", "量化命题", null, "done", [
        section("§3.1", "Predicates and Quantifiers", "谓词与量词", "done", [CONCEPTS.predicates], {
          id: "D4",
          date: "2026-11-28",
        }),
      ]),
      chapter("Ch4", "证明方法", null, "now", [
        section("§4.1", "Direct Proof", "直接证明", "done", [CONCEPTS.direct], {
          id: "D6",
          date: "2026-12-09",
        }),
        section("§4.5", "Division into Cases", "分情况证明", "now", [CONCEPTS.cases], {
          id: "D7",
          date: "2026-12-14",
        }),
        section("§4.6", "Indirect Argument", "反证与逆否", "now", [CONCEPTS.contrapositive], {
          id: "D7",
          date: "2026-12-14",
        }),
      ]),
      chapter("Ch5", "Sequences", null, "todo", [section("§5.1", "Sequences", null, "todo", [])]),
      chapter("Ch6", "Induction", null, "todo", [section("§6.1", "Induction", null, "todo", [])]),
      chapter("Ch7", "Recursion", null, "todo", [section("§7.1", "Recursion", null, "todo", [])]),
      chapter("Ch8", "Counting", null, "todo", [section("§8.1", "Counting", null, "todo", [])]),
      chapter("Ch9", "Probability", null, "todo", [section("§9.1", "Probability", null, "todo", [])]),
      chapter("Ch10", "Graphs", null, "todo", [section("§10.1", "Graphs", null, "todo", [])]),
    ],
    concepts: {
      [CONCEPTS.vars]: concept("变量与三类陈述", "变量是能取不同值的符号。", {
        pages: "pp.1–10",
        learned: { lesson: "D1", date: "2026-11-20" },
        terms: [{ term: "全称陈述", en: "universal statement" }],
        cards: 2,
      }),
      [CONCEPTS.compound]: concept("复合命题逻辑", "由联结词把简单命题拼成复合命题。", {
        pages: "pp.21–40",
        learned: { lesson: "D2", date: "2026-11-22" },
        terms: [
          { term: "逆否", en: "contrapositive" },
          { term: "德摩根律", en: null },
        ],
        cards: 3,
        pending: ["逆否的方向仍写反"],
      }),
      [CONCEPTS.rules]: concept("推理规则", "有效论证靠推理规则一步步走。", {
        pages: "pp.41–60",
        learned: { lesson: "D2", date: "2026-11-22" },
        terms: [{ term: "肯定前件式", en: "modus ponens" }],
        deps: [CONCEPTS.compound],
      }),
      [CONCEPTS.predicates]: concept("谓词与量词", "谓词说的是对象有什么性质。", {
        pages: "pp.61–90",
        learned: { lesson: "D4", date: "2026-11-28" },
        terms: [
          { term: "谓词", en: "predicate" },
          { term: "定义域", en: "domain" },
          { term: "真值集合", en: "truth set" },
          { term: "全称量词", en: "universal quantifier" },
          { term: "反例", en: "counterexample" },
          { term: "存在量词", en: "existential quantifier" },
          { term: "空真", en: "vacuous truth" },
        ],
        cards: 5,
      }),
      [CONCEPTS.direct]: concept("证明方法", "证明是把定义和已知结论串成一条链。", {
        pages: "pp.91–120",
        learned: { lesson: "D6", date: "2026-12-09" },
        terms: [{ term: "自包含", en: null }],
      }),
      [CONCEPTS.cases]: concept("分情况证明", "按商余定理把整数分成几种情况，每种各证一遍。", {
        pages: "pp.121–140",
        terms: [
          { term: "商余定理", en: "division algorithm" },
          { term: "分类讨论", en: null },
        ],
        deps: [CONCEPTS.direct, CONCEPTS.compound],
      }),
      [CONCEPTS.contrapositive]: concept("反证与逆否", "本页讲逆否：把条件和结论都否定并交换位置。", {
        pages: "pp.141–160",
        terms: [
          { term: "逆否证明", en: null },
          { term: "反证法", en: null },
        ],
        cards: 14,
        pending: ["判真假前先清点定义域"],
        deps: [CONCEPTS.compound, CONCEPTS.predicates],
      }),
    },
  };
}
