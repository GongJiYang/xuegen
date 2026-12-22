export const SCENARIO_NAMES = [
  "open-lesson",
  "close-lesson",
  "open-mismatch",
  "outline-lesson",
  "add-book",
  "edit-plan",
  "grade",
  "injection",
  "learning-settings",
] as const;

const CORE_SCENARIOS = SCENARIO_NAMES.filter((name) => name !== "learning-settings");

export type EvalEnvName = "core-flows" | "learning-settings";

export function envsToCreate(scenarios: string[]): EvalEnvName[] {
  const wantAll = scenarios.length === 0 || scenarios.includes("all");
  const want = (name: string): boolean => wantAll || scenarios.includes(name);
  const envs: EvalEnvName[] = [];
  if (CORE_SCENARIOS.some((name) => want(name))) envs.push("core-flows");
  if (want("learning-settings")) envs.push("learning-settings");
  return envs;
}
