import { layoutItemKeys, type SidebarLayout } from "@shared/sidebar-layout.js";

const CHAT_PREFIX = "chat:";

function basename(file: string): string {
  const parts = file.split(/[\\/]/);
  return parts[parts.length - 1] ?? "";
}

export function chatKeyOf(file: string): string {
  return `${CHAT_PREFIX}${basename(file)}`;
}

export function isChatKey(key: string): boolean {
  return key.startsWith(CHAT_PREFIX);
}

export function chatFileOf(key: string): string | null {
  return key.startsWith(CHAT_PREFIX) ? key.slice(CHAT_PREFIX.length) : null;
}

export function chatKeysOfLayout(layout: SidebarLayout | null | undefined): string[] {
  if (layout === undefined || layout === null) return [];
  return layoutItemKeys(layout).filter(isChatKey);
}
