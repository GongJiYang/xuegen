import type { ExerciseReply, ExerciseRequest, ExerciseVerdict } from "../shared/exercise.js";

/** Keep the prompt bounded: only the tail of a long lesson transcript is sent. */
export const EXERCISE_TRANSCRIPT_CHARS = 60000;

const SYSTEM_PROMPT =
  "你是学根的批改助手。下面是一节课到目前为止的对话记录，以及一道「检查理解」题。只做被要求的那一件事，用中文，简短。不要重新讲课，不要出新题。";

/** Build the one-off model prompt for an exercise request. */
export function exercisePrompt(request: ExerciseRequest, transcript: string): { systemPrompt: string; user: string } {
  const tail = transcript.slice(-EXERCISE_TRANSCRIPT_CHARS);
  let user = `<对话记录>\n${tail}\n</对话记录>\n\n题目：${request.question}\n`;
  if (request.prior) user += `\n这题之前的往来：\n${request.prior}\n`;
  if (request.kind === "grade") {
    user += `\n学生的答案：${request.answer}\n\n请批改。第一行只写「对」「部分对」「没对」三者之一，不加别的字；从第二行起用两三句话说明：对就简单点出要点，错就指出错在哪、该怎么想，不要长篇给出完整解答。`;
  } else if (request.kind === "hint") {
    user += `\n学生要一个提示。用一句话给方向，不要给出答案。`;
  } else {
    user += `\n学生追问：${request.followup}\n\n用三句话以内回答。`;
  }
  return { systemPrompt: SYSTEM_PROMPT, user };
}

function verdictOf(line: string): ExerciseVerdict | undefined {
  const marker = line.replace(/[。：]$/, "");
  if (marker === "对") return "right";
  if (marker === "部分对") return "partial";
  if (marker === "没对" || marker === "不对" || marker === "错") return "wrong";
  return undefined;
}

/** Split a grade reply's first-line verdict from its explanation. */
export function parseVerdict(text: string): { verdict?: ExerciseVerdict; text: string } {
  const newline = text.indexOf("\n");
  const firstLine = (newline === -1 ? text : text.slice(0, newline)).trim();
  const verdict = verdictOf(firstLine);
  if (!verdict) return { text };
  return { verdict, text: newline === -1 ? "" : text.slice(newline + 1).trim() };
}

export interface ExerciseDeps {
  transcript(): string;
  complete(systemPrompt: string, user: string): Promise<string>;
}

/** Run one exercise call and shape the reply; never touches the session. */
export async function runExercise(request: ExerciseRequest, deps: ExerciseDeps): Promise<ExerciseReply> {
  let raw: string;
  try {
    const { systemPrompt, user } = exercisePrompt(request, deps.transcript());
    raw = await deps.complete(systemPrompt, user);
  } catch (error) {
    return {
      type: "exercise-reply",
      requestId: request.requestId,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { type: "exercise-reply", requestId: request.requestId, ok: false, error: "模型没有返回内容" };
  }
  if (request.kind !== "grade") {
    return { type: "exercise-reply", requestId: request.requestId, ok: true, text: trimmed };
  }
  const { verdict, text } = parseVerdict(trimmed);
  return {
    type: "exercise-reply",
    requestId: request.requestId,
    ok: true,
    text,
    ...(verdict !== undefined ? { verdict } : {}),
  };
}
