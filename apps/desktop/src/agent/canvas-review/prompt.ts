import type { LessonReviewIssue } from "../../shared/lesson-calls.js";
import type { TeachCard } from "../../shared/canvas-teach.js";
import type { LearningSettings } from "../../shared/learning-flow/settings.js";
import { wrappedMaterialText } from "../canvas/prompt-text.js";
import { canvasBookTeachSystemPrompt } from "../canvas-teach/prompt.js";

export interface FixPromptInput {
  card: TeachCard;
  summary: string;
  issues: readonly LessonReviewIssue[];
  materialTitle: string;
  sourceText: string;
  settings: LearningSettings;
}

function issuesText(issues: readonly LessonReviewIssue[]): string {
  return issues
    .map((issue) => `- 卡里写「${issue.claim}」，原书：${issue.book}；建议：${issue.fix}`)
    .join("\n");
}

export function fixPrompt(input: FixPromptInput): { systemPrompt: string; user: string } {
  const card = { card: input.card, summary: input.summary };
  const user = [
    "按原书订正这张已经写好的讲解卡。只改下面列出的对不上的地方，别的内容、讲法、顺序都不动。",
    `当前这张卡：\n${JSON.stringify(card)}`,
    `要改的地方：\n${issuesText(input.issues)}`,
    `原书（${input.materialTitle}）：\n${wrappedMaterialText(input.materialTitle, input.sourceText)}`,
    `只输出一个 JSON 对象，不要代码块，不要别的字：
{"card":{"n":当前第几张,"total":计划总张数,"title":"卡片标题","covers":["这张卡必须讲到的点"],"paragraphs":["第一段"],"check":"想一想的问题","terms":["术语"],"pages":{"from":起页,"to":止页}},"summary":"不超过 60 字的小结"}`,
    `规则：
- 只改上面列出的地方，其它段落原样保留；n、total、pages、covers、terms、check 照原样留着。
- 不确定的地方不改。`,
  ].join("\n\n");
  return { systemPrompt: canvasBookTeachSystemPrompt(input.settings), user };
}
