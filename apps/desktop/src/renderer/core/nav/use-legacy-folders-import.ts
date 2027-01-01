import { useEffect, useRef } from "react";
import type { SidebarLayout, SidebarLayoutOp } from "@shared/sidebar-layout.js";
import { markLegacyFoldersImported, readLegacyFolders } from "./legacy-folders.js";

export function useLegacyFoldersImport(input: {
  enabled: boolean;
  layout: SidebarLayout | null;
  readFailed: { current: boolean };
  runChange(op: SidebarLayoutOp): Promise<{ ok: unknown }>;
}): void {
  const { enabled, layout, readFailed, runChange } = input;
  const attemptedRef = useRef(false);
  useEffect(() => {
    if (attemptedRef.current || !enabled || readFailed.current || layout === null) return;
    const folders = readLegacyFolders();
    if (folders.length === 0) return;
    attemptedRef.current = true;
    void runChange({ op: "importFolders", folders }).then((outcome) => {
      if (outcome.ok) markLegacyFoldersImported();
    });
  }, [enabled, layout, readFailed, runChange]);
}
