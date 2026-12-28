export const ANKI_ENDPOINT = "http://127.0.0.1:8765";

const LOCAL_ANKI_URL = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/;

export function ankiUrlOverride(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.XUEGEN_ANKI_URL;
  if (raw === undefined || raw === "") return null;
  if (LOCAL_ANKI_URL.test(raw)) return raw;
  console.warn(
    `[main] XUEGEN_ANKI_URL 非法（须为 http://127.0.0.1:<端口> 或 http://localhost:<端口>），已忽略：${raw}`,
  );
  return null;
}

export function ankiEndpoint(env: NodeJS.ProcessEnv = process.env): string {
  return ankiUrlOverride(env) ?? ANKI_ENDPOINT;
}
