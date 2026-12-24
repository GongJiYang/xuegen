export interface LearningValueMap {
  depth: "plain" | "standard" | "deep";
  length: "short" | "standard" | "long";
  points: "few" | "standard" | "many";
  recall: boolean;
  think: boolean;
  review: boolean;
  ahead: boolean;
  autoLink: boolean;
  afterRead: boolean;
  offerCards: boolean;
  cardCount: "few" | "standard" | "many";
  weekly: boolean;
  weeklyCount: "few" | "standard" | "many";
  digest: "short" | "standard" | "long";
  segmentPages: number;
  dailyPages: number;
}

export type LearningKey = keyof LearningValueMap;
export type LearningSettings = Partial<LearningValueMap>;
export type LearningRole = "course" | "control" | "book" | "free" | "canvas";
export type LearningPromptRole = LearningRole | "domain";

export interface LearningChoiceOption {
  value: string;
  label: string;
  say: string;
}

interface LearningOptionBase {
  key: LearningKey;
  step: string;
  group: string;
  title: string;
  note: string;
  roles: readonly LearningRole[];
  needs?: LearningKey;
}

export interface LearningChoiceDef extends LearningOptionBase {
  kind: "choice";
  default: string;
  options: readonly LearningChoiceOption[];
}

export interface LearningToggleDef extends LearningOptionBase {
  kind: "toggle";
  default: boolean;
  say?: string;
}

export interface LearningPagesDef extends LearningOptionBase {
  kind: "pages";
  default: number;
  min: number;
  max: number;
  increment: number;
  say: (value: number) => string;
}

export type LearningOptionDef = LearningChoiceDef | LearningToggleDef | LearningPagesDef;

export const DEFAULTS: LearningValueMap = {
  depth: "standard",
  length: "standard",
  points: "standard",
  recall: true,
  think: true,
  review: true,
  ahead: true,
  autoLink: true,
  afterRead: false,
  offerCards: true,
  cardCount: "standard",
  weekly: true,
  weeklyCount: "standard",
  digest: "standard",
  segmentPages: 20,
  dailyPages: 30,
};

export const LEARNING_OPTIONS: readonly LearningOptionDef[] = [
  {
    key: "depth",
    step: "teach",
    group: "讲课",
    title: "讲解深浅",
    note: "用多少术语、推导到多深",
    kind: "choice",
    default: DEFAULTS.depth,
    options: [
      { value: "plain", label: "大白话", say: "讲解用大白话：少用术语，一次只推进一个点。" },
      { value: "standard", label: "标准", say: "" },
      { value: "deep", label: "深入", say: "讲解往深里走：补上推导、边界情况和反例。" },
    ],
    roles: ["course", "free", "book", "canvas"],
  },
  {
    key: "length",
    step: "teach",
    group: "讲课",
    title: "讲多细",
    note: "每一节写多长",
    kind: "choice",
    default: DEFAULTS.length,
    options: [
      { value: "short", label: "精简", say: "每节讲得精简，只讲主线。" },
      { value: "standard", label: "标准", say: "" },
      { value: "long", label: "展开", say: "每节讲得展开，多给例子。" },
    ],
    roles: ["course", "free", "canvas"],
  },
  {
    key: "points",
    step: "open",
    group: "讲课",
    title: "今日要点",
    note: "开课时列几条术语",
    kind: "choice",
    default: DEFAULTS.points,
    options: [
      { value: "few", label: "3–5 条", say: "今日要点写 3–5 条。" },
      { value: "standard", label: "4–8 条", say: "" },
      { value: "many", label: "6–10 条", say: "今日要点写 6–10 条。" },
    ],
    roles: ["course"],
  },
  {
    key: "recall",
    step: "open",
    group: "讲课",
    title: "开场回忆题",
    note: "开课先问一道上次的内容",
    kind: "toggle",
    default: DEFAULTS.recall,
    say: "开课不出回忆题，直接开讲。",
    roles: ["course"],
  },
  {
    key: "think",
    step: "think",
    group: "讲课",
    title: "想一想",
    note: "每节末尾的小题",
    kind: "toggle",
    default: DEFAULTS.think,
    say: "学习卡不带小题（不填 check）。",
    roles: ["course", "canvas"],
  },
  {
    key: "review",
    step: "review-card",
    group: "讲课",
    title: "自动对照原书",
    note: "每节写完核对一次原书，多花一次模型调用",
    kind: "toggle",
    default: DEFAULTS.review,
    roles: [],
  },
  {
    key: "ahead",
    step: "ahead",
    group: "讲课",
    title: "预先写好下一节",
    note: "你还在看这节时先写下一节；关了就点「生成下一节」才写",
    kind: "toggle",
    default: DEFAULTS.ahead,
    roles: [],
  },
  {
    key: "autoLink",
    step: "canvas-link",
    group: "讲课",
    title: "学根自己连线",
    note: "画布上长出新卡时，看它和前面哪张有关，有就连一条线；关了就不再连，已经连的留着",
    kind: "toggle",
    default: DEFAULTS.autoLink,
    roles: [],
  },
  {
    key: "afterRead",
    step: "after-read",
    group: "收课与复习",
    title: "课后读",
    note: "收课时把今天讲到的原书页列进今日卡；关了只是不再新增",
    kind: "toggle",
    default: DEFAULTS.afterRead,
    say: "收课时把今天讲到的原书页写进课后读。",
    roles: ["course"],
  },
  {
    key: "offerCards",
    step: "cards",
    group: "收课与复习",
    title: "收课后提议做卡",
    note: "关了仍可以用 /制卡",
    kind: "toggle",
    default: DEFAULTS.offerCards,
    say: "收课后不提议做卡。",
    roles: ["course"],
  },
  {
    key: "cardCount",
    step: "cards",
    group: "收课与复习",
    title: "一节课做几张卡",
    note: "",
    kind: "choice",
    default: DEFAULTS.cardCount,
    options: [
      { value: "few", label: "3–6 张", say: "一节课做 3–6 张卡。" },
      { value: "standard", label: "按内容，不限", say: "" },
      { value: "many", label: "10–20 张", say: "一节课做 10–20 张卡。" },
    ],
    roles: ["course", "free"],
    needs: "offerCards",
  },
  {
    key: "weekly",
    step: "weekly",
    group: "收课与复习",
    title: "周核实",
    note: "整合日出几道题核对这一周",
    kind: "toggle",
    default: DEFAULTS.weekly,
    say: "不安排周核实，也不提醒。",
    roles: ["course", "control"],
  },
  {
    key: "weeklyCount",
    step: "weekly",
    group: "收课与复习",
    title: "周核实出几道题",
    note: "",
    kind: "choice",
    default: DEFAULTS.weeklyCount,
    options: [
      { value: "few", label: "1 道", say: "周核实出 1 道题。" },
      { value: "standard", label: "2–3 道", say: "" },
      { value: "many", label: "4–5 道", say: "周核实出 4–5 道题。" },
    ],
    roles: ["course"],
    needs: "weekly",
  },
  {
    key: "digest",
    step: "digest",
    group: "读书",
    title: "代读要点写多长",
    note: "",
    kind: "choice",
    default: DEFAULTS.digest,
    options: [
      { value: "short", label: "短", say: "代读要点写短一些，每栏一两句。" },
      { value: "standard", label: "标准", say: "" },
      { value: "long", label: "详细", say: "代读要点写详细，每栏展开讲。" },
    ],
    roles: ["book", "control"],
  },
  {
    key: "segmentPages",
    step: "self-read",
    group: "读书",
    title: "自己读一段最多几页",
    note: "排书时按这个切",
    kind: "pages",
    default: DEFAULTS.segmentPages,
    min: 10,
    max: 40,
    increment: 5,
    say: (value) => `自己读的书一段最多 ${value} 页。`,
    roles: ["control", "book"],
  },
  {
    key: "dailyPages",
    step: "today",
    group: "读书",
    title: "每天读书最多几页",
    note: "超过会提醒，不会拦",
    kind: "pages",
    default: DEFAULTS.dailyPages,
    min: 10,
    max: 80,
    increment: 5,
    say: (value) => `书房每天合计最多 ${value} 页。`,
    roles: ["control", "book"],
  },
];
