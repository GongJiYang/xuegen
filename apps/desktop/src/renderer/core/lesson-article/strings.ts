export const articleStrings = {
  cardLabel: (n: number) => `第 ${n} 张`,
  pages: (from: number, to: number) => (from === to ? `原书 p.${from}` : `原书 pp.${from}–${to}`),
  bookPane: (from: number, to: number) =>
    from === to ? `原书 · p.${from}` : `原书 · pp.${from}–${to}`,
  backlinks: "链接到这里",
  closePane: "关掉这一列",
  closeAll: "关掉右边",
  noBacklinks: "今天的卡里还没有别处提到它",
  noPage: "库里还没有这个概念页，收课时会补写",
  loading: "在读…",
  earlier: (n: number) => `前 ${n} 张`,
  next: "下一张 →",
  writing: "在写下一张…",
  check: "小题",
  reviewing: "在对照原书",
  reviewOk: "✓ 已对照原书",
  reviewDoubt: (n: number) => `${n} 处存疑`,
  reviewSkipped: "没对照原书",
  reviewFailed: "没对照成",
  reviewFailedTitle: "点一下再对照一次",
  reviewFixed: "按原书改好了",
  doubtTitle: "对不上",
  bookSays: "原书",
  noCourse: "没认出这是哪门课，读不到原书",
  suggest: "建议",
  fix: "按原书改这张卡",
  keep: "我看过了，卡片没错",
  fixing: "在按原书改…",
  fixLabel: (n: number) => `按原书改第 ${n} 张`,
  fixPrompt: (n: number, issues: { claim: string; book: string; fix: string }[]) =>
    `第 ${n} 张学习卡对照原书有存疑，请按原书改：\n${issues
      .map((issue) => `- 卡里写「${issue.claim}」，原书：${issue.book}；建议：${issue.fix}`)
      .join("\n")}\n只改这些句子，重新交第 ${n} 张（n 不变），别的卡不动。`,
  asked: (n: number) => `问 ${n}`,
  nextPrompt: "下一张",
  reportLabel: "学习卡小题",
  answerPlaceholder: "写你的答案",
  hint: "提示",
  skip: "跳过",
  submit: "交",
  grading: "在批改…",
  verdict: { right: "对", partial: "部分对", wrong: "没对" },
  skipped: "跳过了",
  retry: "再交一次",
  label: "学习文章",
  answering: "在回答…",
  notAnswered: "还没有回答",
  questionFailed: (question: string) => `「${question}」没答出来`,
  questionFailedWith: (question: string, summary: string) =>
    `「${question}」没答出来：${summary}`,
  nextFailed: "下一张没写出来",
  nextFailedWith: (summary: string) => `下一张没写出来：${summary}`,
  openMode: "讲课方式：文章式",
  askHint: "问 ⌘↵",
  askPlaceholder: "这一段哪里不懂？",
  askSend: "问",
  followPlaceholder: "接着问",
  askError: (e: string) => `没问成：${e}`,
} as const;

export const endArticle = {
  amount: "今天的量",
  difficulty: "难度",
  amounts: ["偏少", "刚好", "偏多"],
  levels: ["轻松", "正好", "吃力"],
  tip: "已告诉学根，写进这次的学习记录；后面的课怎么按它重排，下一步会先给你看预览。",
  cards: (cards: number, reviewed: number, doubts: number, fixed: number): string => {
    const head = `学习卡 ${cards} 张`;
    const parts: string[] = [];
    if (reviewed > 0) parts.push(`对照原书 ${reviewed} 张`);
    if (doubts > 0) parts.push(`${doubts} 处存疑`);
    if (fixed > 0) parts.push(`${fixed} 处改过`);
    return parts.length === 0 ? head : `${head} · ${parts.join("，")}`;
  },
  checks: (
    checks: { right: number; partial: number; wrong: number; skipped: number },
    asks: number,
  ): string => {
    const parts: string[] = [];
    if (checks.right > 0) parts.push(`对 ${checks.right}`);
    if (checks.partial > 0) parts.push(`部分对 ${checks.partial}`);
    if (checks.wrong > 0) parts.push(`没对 ${checks.wrong}`);
    if (checks.skipped > 0) parts.push(`跳过 ${checks.skipped}`);
    if (asks > 0) parts.push(`提问 ${asks} 次`);
    return parts.length === 0 ? "" : `小题：${parts.join(" · ")}`;
  },
  feedbackPrompt: (amount: string, level: string, report: string | null): string => {
    const head = `这节课的反馈：量 ${amount} · 难度 ${level}。请在这次的学习记录里加一行「反馈：量 ${amount} · 难度 ${level}」。`;
    return report === null ? head : `${head}\n\n${report}`;
  },
} as const;
