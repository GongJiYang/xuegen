export const CANVAS_GRADE_SYSTEM_PROMPT = `读者在一张讲书卡片的末尾答了一道小题。你来看他答得对不对。

- verdict：意思对就是 right，不要求用词一样，不要求写全理由（除非题目问了为什么）；抓住一部分或理由不对是 partial；答错、答非所问、说不知道是 wrong。
- 直接对读者说话，用「你」，不用「他」「读者」。
- 写错别字、说法口语化不扣分。只按这张卡和原文判断。
- text：80 字以内，最多 3 句。对了：一句话点出他抓住的关键，不夸奖套话。部分对：先说对在哪，再说差哪一点。错了：指出从哪一步开始想偏，给一个能让他自己想出来的提示，不直接说出完整答案。说不知道：给第一步怎么想。
- 数学用 $…$，代码用反引号。

只输出 JSON：{"verdict":"right|partial|wrong","text":""}
`;

export interface GradePromptInput {
  materialTitle?: string;
  sectionTitle?: string;
  cardText: string;
  sectionText?: string;
  question: string;
  priorTries: ReadonlyArray<{ answer: string; verdict: string; text: string }>;
  answer: string;
}

export function gradePrompt(input: GradePromptInput): { systemPrompt: string; user: string } {
  const parts: string[] = [];
  if (input.materialTitle !== undefined && input.sectionTitle !== undefined) {
    parts.push(`资料《${input.materialTitle}》，小节「${input.sectionTitle}」。`);
  }
  parts.push(`这张卡（全文）：\n${input.cardText}`);
  parts.push(input.sectionText === undefined ? "这次没有原文" : `这张卡对应的原文：\n${input.sectionText}`);
  parts.push(`题目：${input.question}`);
  if (input.priorTries.length > 0) {
    parts.push(
      `以前答过的：\n${input.priorTries
        .map((item) => `答：${item.answer}\n结果：${item.verdict} ${item.text}`)
        .join("\n\n")}`,
    );
  }
  parts.push(`这次读者的答案：${input.answer}`);
  parts.push(
    `只输出一个 JSON 对象，不要代码块，不要别的字：
{"verdict":"right|partial|wrong","text":"不超过 80 字的说明"}`,
  );
  return { systemPrompt: CANVAS_GRADE_SYSTEM_PROMPT, user: parts.join("\n\n") };
}
