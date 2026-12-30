const ABS_PATH = /(?:^|[\s（(：:])(?:~\/|\/)[^\s，。；：:)）]*/g;
const REL_PATH = /\b(?:wiki|skills|raw|\.close)\/[^\s，。；：:)）]*/g;
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
const TAINT_FAILURE = "写的时候读了外来资料，按安全规则没有写库";

function isTaintRejection(text: string): boolean {
  return text.includes("读了外来资料") && text.includes("不写库");
}

export function cleanReason(input: string): string {
  if (isTaintRejection(input)) return TAINT_FAILURE;
  const lines = input
    .replace(ANSI, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const line = lines.find((item) => !/^at\s/.test(item) && !/^\^+$/.test(item)) ?? "";
  const cleaned = line
    .replace(/^(?:course-close|record-summary|canvas-finish):\s*/i, "")
    .replace(/^Command failed(?: with exit code \d+)?:\s*/i, "")
    .replace(/^Error:\s*/i, "")
    .replace(ABS_PATH, "")
    .replace(REL_PATH, "")
    .replace(/\s+/g, " ")
    .replace(/[（(]\s*[)）]/g, "")
    .replace(/[：:，,。;；\s]+$/, "")
    .trim();
  return [...cleaned].slice(0, 200).join("");
}

function toolResultText(result: unknown): string {
  if (typeof result === "string") return result;
  const content = (result as { content?: unknown } | null)?.content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (part): part is { type: string; text: string } =>
        typeof part === "object" &&
        part !== null &&
        (part as { type?: unknown }).type === "text" &&
        typeof (part as { text?: unknown }).text === "string",
    )
    .map((part) => part.text)
    .join("\n");
}

function firstProblem(text: string): string | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as unknown;
    const problems =
      typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { problems?: unknown }).problems)
        ? (parsed as { problems: unknown[] }).problems
        : [];
    const first = problems[0];
    if (typeof first !== "object" || first === null) return null;
    const detail = (first as { detail?: unknown }).detail;
    if (typeof detail !== "string") return null;
    const clean = cleanReason(detail);
    return clean === "" ? null : clean;
  } catch {
    return null;
  }
}

export function reasonFromToolError(result: unknown): string | null {
  const text = toolResultText(result);
  if (text.trim() === "") return null;
  if (isTaintRejection(text)) return TAINT_FAILURE;
  const problem = firstProblem(text);
  if (problem !== null) return problem;
  const clean = cleanReason(text);
  return clean === "" ? null : clean;
}

export function reasonFromAssistantError(message: unknown): string | null {
  const record = message as { role?: unknown; stopReason?: unknown; errorMessage?: unknown } | null | undefined;
  if (record?.role !== "assistant" || record.stopReason !== "error") return null;
  const raw = typeof record.errorMessage === "string" ? record.errorMessage : "";
  const clean = cleanReason(raw);
  return clean === "" ? "模型返回错误" : clean;
}
