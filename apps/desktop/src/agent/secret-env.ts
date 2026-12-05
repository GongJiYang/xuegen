/**
 * Keep credentials out of bash child processes (design principle #9: they are
 * not readable). The bash tool inherits the agent process environment, so a
 * model that runs `env` would otherwise see `*_API_KEY`, `*_TOKEN`, etc. Each
 * wrapped command unsets the matching names first.
 */

export const SECRET_ENV_RE = /(API_KEY|_TOKEN|_SECRET|SECRET_KEY|PASSWORD|ACCESS_KEY)$/i;

const ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Names in `env` that look like credentials and hold a non-empty value, sorted. */
export function secretEnvNames(env: NodeJS.ProcessEnv): string[] {
  return Object.keys(env)
    .filter((name) => SECRET_ENV_RE.test(name) && env[name] !== undefined && env[name] !== "")
    .sort();
}

/**
 * Prefix `command` with `unset <names>;`. Names go through a second whitelist
 * so only real shell identifiers reach the command line; an empty list (or one
 * with nothing usable) leaves the command untouched.
 */
export function withoutSecrets(command: string, names: readonly string[]): string {
  if (names.length === 0) return command;
  const valid = names.filter((name) => ENV_NAME_RE.test(name));
  if (valid.length === 0) return command;
  return `unset ${valid.join(" ")}; ${command}`;
}
