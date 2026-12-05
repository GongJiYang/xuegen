/** 「检查理解」答题栏 → agent：批改 / 提示 / 追问，一次单独的模型调用，不进会话（设计稿 answer-panel-1205）。 */
export type ExerciseKind = "grade" | "hint" | "followup";
export type ExerciseVerdict = "right" | "partial" | "wrong";

export interface ExerciseRequest {
  type: "exercise";
  requestId: string;
  kind: ExerciseKind;
  /** 题干（Markdown）。 */
  question: string;
  /** grade：要批改的答案；followup：可省。 */
  answer?: string | undefined;
  /** followup：学生的追问。 */
  followup?: string | undefined;
  /** 这题在答题栏里已有的往来（之前的答案、批改、提示、追问），纯文本；可省。 */
  prior?: string | undefined;
  sessionId?: string | undefined;
}

export type ExerciseReply =
  | { type: "exercise-reply"; requestId: string; ok: true; text: string; verdict?: ExerciseVerdict | undefined }
  | { type: "exercise-reply"; requestId: string; ok: false; error: string };

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === "string";
}

function isExerciseKind(value: unknown): value is ExerciseKind {
  return value === "grade" || value === "hint" || value === "followup";
}

/** Runtime guard for an `exercise` request crossing the process boundary. */
export function isExerciseRequest(value: Record<string, unknown>): boolean {
  if (!isNonEmptyString(value.requestId)) return false;
  if (!isNonEmptyString(value.question)) return false;
  if (!isExerciseKind(value.kind)) return false;
  if (!isOptionalString(value.answer)) return false;
  if (!isOptionalString(value.followup)) return false;
  if (!isOptionalString(value.prior)) return false;
  if (!isOptionalString(value.sessionId)) return false;
  if (value.kind === "grade" && !isNonEmptyString(value.answer)) return false;
  if (value.kind === "followup" && !isNonEmptyString(value.followup)) return false;
  return true;
}
