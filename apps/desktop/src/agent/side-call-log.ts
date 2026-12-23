import type { SessionRole } from "../shared/protocol.js";
import { roleId } from "./guard/roles.js";
import { appendRunRecord } from "./run-log-file.js";

export function appendSideCallRun(input: {
  home: string;
  sessionId: string | undefined;
  model: { provider: string; id: string } | null | undefined;
  role: SessionRole;
  started: number;
  calls: number;
  ok: boolean;
  error?: string | undefined;
}): void {
  appendRunRecord(input.home, {
    start: new Date(input.started).toISOString(),
    durationMs: Date.now() - input.started,
    session: input.sessionId ?? "",
    role: roleId(input.role),
    model: input.model ? `${input.model.provider}/${input.model.id}` : "",
    llmCalls: input.calls,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    tools: {},
    toolErrors: 0,
    skills: [],
    retries: Math.max(0, input.calls - 1),
    outcome: input.ok ? "ok" : "error",
    ...(input.ok ? {} : { error: (input.error ?? "").slice(0, 200) }),
  });
}
