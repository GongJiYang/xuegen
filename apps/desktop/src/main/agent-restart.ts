export interface AgentRestartState {
  running: boolean;
  quitting: boolean;
}

export interface AgentRestartPlan {
  start: boolean;
}

export function planAgentRestart(state: AgentRestartState): AgentRestartPlan {
  return { start: !state.running && !state.quitting };
}
