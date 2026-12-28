export interface AgentRestartState {
  running: boolean;
  broken: boolean;
  quitting: boolean;
}

export interface AgentRestartPlan {
  stop: boolean;
  start: boolean;
}

export function planAgentRestart(state: AgentRestartState): AgentRestartPlan {
  if (state.quitting) return { stop: false, start: false };
  if (!state.running) return { stop: false, start: true };
  if (state.broken) return { stop: true, start: true };
  return { stop: false, start: false };
}

export interface AgentExitState {
  current: object | null;
  exited: object;
  quitting: boolean;
  code: number;
  restartCount: number;
}

export type AgentExitPlan =
  | { action: "ignore" }
  | { action: "stopped" }
  | { action: "restart"; nextCount: number }
  | { action: "gaveUp"; nextCount: number };

export function planAgentExit(state: AgentExitState): AgentExitPlan {
  if (state.current !== state.exited) return { action: "ignore" };
  if (state.quitting || state.code === 0) return { action: "stopped" };
  const nextCount = state.restartCount + 1;
  return nextCount <= 3
    ? { action: "restart", nextCount }
    : { action: "gaveUp", nextCount };
}
