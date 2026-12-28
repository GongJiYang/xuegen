export interface AgentRestartState {
  running: boolean;
  quitting: boolean;
}

export interface AgentRestartPlan {
  start: boolean;
  resetRestartCount: boolean;
}

export function planAgentRestart(state: AgentRestartState): AgentRestartPlan {
  const start = !state.running && !state.quitting;
  return { start, resetRestartCount: start };
}
