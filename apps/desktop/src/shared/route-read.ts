export interface RouteReadRequest {
  type: "route-read";
  requestId: string;
  slug: string;
  path?: string | undefined;
  text?: string | undefined;
}

export type RouteReadReply =
  | { type: "route-read-reply"; requestId: string; ok: true; slug: string }
  | { type: "route-read-reply"; requestId: string; ok: false; error: string };

const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
const MAX_TEXT_CHARS = 200000;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isAbsolutePath(value: string): boolean {
  return value.startsWith("/") || value.startsWith("\\\\") || /^[A-Za-z]:[\\/]/.test(value);
}

export function isRouteReadRequest(value: Record<string, unknown>): boolean {
  if (!isNonEmptyString(value.requestId)) return false;
  if (typeof value.slug !== "string" || !SLUG_RE.test(value.slug)) return false;
  const hasPath = isNonEmptyString(value.path);
  const hasText = isNonEmptyString(value.text);
  if (hasPath === hasText) return false;
  if (isNonEmptyString(value.path)) {
    if (!isAbsolutePath(value.path) || /[\r\n]/.test(value.path)) return false;
  }
  if (isNonEmptyString(value.text) && value.text.length > MAX_TEXT_CHARS) return false;
  return true;
}
