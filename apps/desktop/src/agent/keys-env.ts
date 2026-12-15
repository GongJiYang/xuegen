import { KEY_ENV_RE } from "../shared/model-sources.js";

export function applyKeyEnv(
  env: Record<string, string>,
  target: Record<string, string | undefined>,
): void {
  for (const name of Object.keys(target)) {
    if (KEY_ENV_RE.test(name) && !Object.prototype.hasOwnProperty.call(env, name)) {
      delete target[name];
    }
  }
  for (const [name, value] of Object.entries(env)) {
    if (KEY_ENV_RE.test(name)) target[name] = value;
  }
}

export async function reloadModelRuntimes(
  runtimes: Iterable<{ refresh(options: { allowNetwork: boolean }): Promise<unknown> }>,
): Promise<void> {
  for (const runtime of runtimes) {
    try {
      await runtime.refresh({ allowNetwork: false });
    } catch {
      continue;
    }
  }
}
