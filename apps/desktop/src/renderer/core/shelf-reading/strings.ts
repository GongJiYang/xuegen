/** 读书重设计（reading-redesign-1203.html）的书房文案。core/strings.ts 已到上限，所以单放。 */
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const WEEKDAY_NAMES = ["一", "二", "三", "四", "五", "六", "日"] as const;

function readDays(raw: string | null): number[] {
  if (raw === null) return [];
  const indexes = raw
    .split(",")
    .map((token) => WEEKDAYS.indexOf(token.trim() as (typeof WEEKDAYS)[number]))
    .filter((index) => index >= 0);
  return [...new Set(indexes)].sort((left, right) => left - right);
}

export const shelfReadingStrings = {
  modes: { self: "自己读", proxy: "代读", course: "跟课读" } as const,
  /** 代读书第一行的进度：「要点 2 / 12 段」。 */
  digestProgress: (done: number, total: number): string => `要点 ${done} / ${total} 段`,
  /** meta 末尾：「做卡 开」/「做卡 关」。 */
  cardsState: (on: boolean): string => `做卡 ${on ? "开" : "关"}`,
  /** 开关按钮文字＝点了以后的状态：现在关 →「做卡：开」。 */
  cardsToggle: (on: boolean): string => `做卡：${on ? "关" : "开"}`,
  /** days 原串 → 「周一、五、六」；null → 自己读「每天」、代读「每天一段」。 */
  days: (raw: string | null, proxy: boolean): string => {
    const indexes = readDays(raw);
    if (indexes.length === 0 || indexes.length === WEEKDAYS.length) {
      return proxy ? "每天一段" : "每天";
    }
    const names = indexes.map((index) => WEEKDAY_NAMES[index]);
    return `周${names[0]}${names.slice(1).map((name) => `、${name}`).join("")}`;
  },
  courseHeading: "主课教材（跟课读）",
  /** 书房弹框里代读书单列一节的标题（shelf-dialog-1204 ④）。 */
  dialogProxy: "代读",
  /** 代读节里的「看要点 →」链接文字。 */
  viewDigestArrow: "看要点 →",
  courseUnread: (n: number): string => (n === 0 ? "课后读都读完了" : `课后读 ${n} 条没读`),
  tabBooks: "书",
  tabPapers: (inbox: number): string => (inbox > 0 ? `论文 ${inbox}` : "论文"),
  /** 书房块标题旁：「3 本在读 · 2 篇待读」；没有待读就只写前半。 */
  caption: (reading: number, inbox: number): string =>
    inbox > 0 ? `${reading} 本在读 · ${inbox} 篇待读` : `${reading} 本在读`,
  weekNote: "柱子只算自己读的页；代读不占你的时间，不算。",
  modeTitle: "改读法",
  modeHints: {
    self: "每天一段读原文，卡住点陪读",
    proxy: "学根每天读一段、写要点，你看要点",
    course: "主课教材：只留课后读，不排期",
  } as const,
  repace: "换个节奏",
  ok: "好",
  cancel: "取消",
  inbox: "待读",
  done: "读完",
  papersLoading: "加载中…",
  inboxEmpty: "还没有待读的论文。",
  doneEmpty: "还没有读完的论文。",
  priority: { high: "高", medium: "中", low: "低" } as const,
  /** 待读论文的 meta：「arXiv 1706.03762 · 15 页 · 12-03 收进来」；没有页数就省掉那段；url 不是 arXiv 写「PDF」。 */
  paperMeta: (url: string, pages: number | null, added: string): string => {
    const arxiv = /arxiv\.org\/(?:abs|pdf)\/([0-9.]+)/.exec(url);
    const source = arxiv === null ? "PDF" : `arXiv ${arxiv[1]}`;
    const parts = [source];
    if (pages !== null) parts.push(`${pages} 页`);
    parts.push(`${added.slice(5)} 收进来`);
    return parts.join(" · ");
  },
  /** 读完论文的 meta：「12-01 · 做卡 关」。 */
  paperDoneMeta: (read: string, cardsOn: boolean): string =>
    `${read.slice(5)} · 做卡 ${cardsOn ? "开" : "关"}`,
  actProxy: "代读",
  actSelf: "自己读",
  actPriority: "改优先级",
  actDrop: "不读了",
  actDropConfirm: "确定不读了？",
  addPaper: "加论文",
  findPaper: "找论文",
  formHintSelf: "自己读：每天一段读原文，卡住点陪读。",
  formHintProxy: "代读：学根每天读一段，写进书页「要点」。",
  formCards: "做卡",
  formSendBook: "排一下",
  formPaperTitle: "加论文",
  formPaperLink: "链接 / 路径",
  formPaperPlaceholder: "arXiv 链接，或 PDF 路径",
  formPaperPriority: "优先级",
  formPaperNote: "只收进「待读」，不读、不花模型额度。读法到时候在待读里点。",
  formPaperMissing: "先填链接或 PDF 路径。",
  formPaperSend: "收进来",
  cardsWords: { off: "关", on: "开" } as const,
  digestRow: (short: string, index: number): string => `${short} · 第 ${index} 段要点`,
  digestSubTodo: (chunk: { from: number; to: number }): string => `代读 · pp.${chunk.from}–${chunk.to}`,
  digestSubDone: (chunk: { from: number; to: number }): string =>
    `代读 · 学根已读 pp.${chunk.from}–${chunk.to}`,
  digestWrite: "写今天的要点",
  digestView: "看要点",
  digestTitle: (short: string, index: number): string => `${short} · 第 ${index} 段要点`,
  paperDigestSub: "论文要点",
  /** 书房页：不属于任何科目的书（shelf-1206 ①）。 */
  noSubject: "不属于科目",
  subjectLink: "科目页 →",
  courseLine: (n: number): string =>
    n === 0 ? "主课教材 · 课后读都读完了" : `主课教材 · 课后读 ${n} 条没读（在科目页看）`,
  unplannedLine: (role: string): string => (role === "" ? "没排" : `没排 · ${role}`),
  askControl: "改排期（暂停、换节奏、目标日期）跟总控说",
  askControlLink: "和总控说 →",
  modeTrigger: (mode: string): string => `${mode} ▾`,
};
