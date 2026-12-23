export interface CompleteDeps {
  complete(systemPrompt: string, user: string): Promise<string>;
}

let activeModelCalls = 0;
const modelWaiters: Array<() => void> = [];

async function limitedCall<T>(fn: () => Promise<T>): Promise<T> {
  if (activeModelCalls >= 2) {
    await new Promise<void>((resolvePromise) => modelWaiters.push(resolvePromise));
  }
  activeModelCalls += 1;
  try {
    return await fn();
  } finally {
    activeModelCalls -= 1;
    const next = modelWaiters.shift();
    if (next !== undefined) next();
  }
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: string }
  | { ok: "retry"; reason: string; value: T };

export async function completeValidated<T>(
  deps: CompleteDeps,
  systemPrompt: string,
  user: string,
  validate: (raw: string) => ValidationResult<T>,
  choose?: (first: T, second: T) => T,
): Promise<{ ok: true; value: T } | { ok: false; reason: string }> {
  let reason = "";
  let currentUser = user;
  let firstRetry: T | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const raw = await limitedCall(() => deps.complete(systemPrompt, currentUser));
    const result = validate(raw);
    if (result.ok === true) {
      if (attempt === 1 && firstRetry !== null && choose !== undefined) {
        return { ok: true, value: choose(firstRetry, result.value) };
      }
      return { ok: true, value: result.value };
    }
    if (result.ok === "retry") {
      if (attempt === 1) {
        const value = firstRetry !== null && choose !== undefined ? choose(firstRetry, result.value) : result.value;
        return { ok: true, value };
      }
      firstRetry = result.value;
      reason = result.reason;
    } else {
      reason = result.reason;
    }
    currentUser = `${user}\n\n上一次的输出有问题：${reason}。请改正后重新只输出 JSON。`;
  }
  return { ok: false, reason };
}
