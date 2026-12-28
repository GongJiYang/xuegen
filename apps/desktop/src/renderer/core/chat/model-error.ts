export type ModelErrorKind = "auth" | "balance" | "rate" | "network" | "aborted" | "generic";

export type ModelErrorAction = "keys" | "model" | "retry";

export interface TranslatedError {
  summary: string;
  detail: string | null;
}

export const MODEL_ERROR_SUMMARIES = {
  auth: "模型来源没有接受这个密钥",
  balance: "这个来源的余额不够了",
  rate: "模型现在忙不过来，等一会儿再试",
  network: "和模型的连接断了",
  aborted: "已停止",
  generic: "这次没答出来",
} as const;

export function isAborted(text: string): boolean {
  return /已中止|aborted|request was aborted/i.test(text.trim());
}

function isAuth(text: string): boolean {
  return /\b401\b|\b403\b|invalid[\s_-]*x-api-key|invalid[\s_-]*api[\s_-]*key|unauthorized|authentication|api key/i.test(
    text,
  );
}

function isRateLimit(text: string): boolean {
  return /\b429\b|rate[\s_-]*limit|too many requests|overloaded|限流/i.test(text);
}

function isBalance(text: string): boolean {
  return /\b402\b|insufficient[\s_-]*balance|insufficient[\s_-]*quota|余额不足/i.test(text);
}

function isNetwork(text: string): boolean {
  return /ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ECONNABORTED|EPIPE|terminated|premature close|other side closed|fetch failed|network|socket hang up|timed? out|connection[\s_-]*(?:error|closed|refused|reset|timeout)/i.test(
    text,
  );
}

export function modelErrorKind(raw: string): ModelErrorKind {
  const text = raw.trim();
  if (isBalance(text)) return "balance";
  if (isAuth(text)) return "auth";
  if (isRateLimit(text)) return "rate";
  if (isNetwork(text)) return "network";
  if (isAborted(text)) return "aborted";
  return "generic";
}

export function modelErrorActions(kind: ModelErrorKind): ModelErrorAction[] {
  switch (kind) {
    case "auth":
      return ["keys", "retry"];
    case "balance":
      return ["model", "retry"];
    case "rate":
      return ["retry", "model"];
    case "network":
      return ["retry"];
    case "generic":
      return ["retry", "model"];
    case "aborted":
      return [];
  }
}

function summaryFor(kind: ModelErrorKind, source: string | null): string {
  if (kind === "aborted" || kind === "generic") return MODEL_ERROR_SUMMARIES[kind];
  if (!source) return MODEL_ERROR_SUMMARIES[kind];
  switch (kind) {
    case "auth":
      return `「${source}」没有接受这个密钥`;
    case "balance":
      return `「${source}」的余额不够了`;
    case "rate":
      return `「${source}」现在忙不过来，等一会儿再试`;
    case "network":
      return `和「${source}」的连接断了`;
  }
}

export function translateModelError(raw: string, source: string | null = null): TranslatedError {
  const text = raw.trim();
  const kind = modelErrorKind(raw);
  if (kind === "aborted") return { summary: MODEL_ERROR_SUMMARIES.aborted, detail: null };
  return {
    summary: summaryFor(kind, source),
    detail: kind === "generic" ? text || null : text,
  };
}
