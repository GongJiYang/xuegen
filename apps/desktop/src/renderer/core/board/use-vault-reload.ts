import { useEffect, useRef } from "react";
import type { AgentToHostMessage } from "@shared/protocol.js";
import * as client from "../client.js";
import { useVaultReloadAll } from "./reload-registry.js";
import { useReloadOnAnswer, useReloadOnFocusAndDay } from "./use-reload-on-answer.js";

const VAULT_EVENT_INTERVAL_MS = 1000;

interface ReloadScheduler {
  request(): void;
  dispose(): void;
}

export function createReloadScheduler(run: () => void, intervalMs: number): ReloadScheduler {
  let lastRun: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const fire = (): void => {
    timer = null;
    lastRun = Date.now();
    run();
  };

  return {
    request: (): void => {
      if (timer !== null) return;
      const stamp = Date.now();
      if (lastRun === null || stamp - lastRun >= intervalMs) {
        lastRun = stamp;
        run();
        return;
      }
      timer = setTimeout(fire, intervalMs - (stamp - lastRun));
    },
    dispose: (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}

function isHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

export function useVaultReloadTriggers(streaming: boolean): void {
  const reloadAll = useVaultReloadAll();
  const latest = useRef(reloadAll);
  useEffect(() => {
    latest.current = reloadAll;
  }, [reloadAll]);
  useReloadOnAnswer(streaming, reloadAll);
  useReloadOnFocusAndDay(reloadAll);

  useEffect(() => {
    const scheduler = createReloadScheduler(() => latest.current(), VAULT_EVENT_INTERVAL_MS);
    let pending = false;

    const onEvent = (event: AgentToHostMessage): void => {
      if (event.type !== "vault-changed") return;
      if (isHidden()) {
        pending = true;
        return;
      }
      scheduler.request();
    };

    const onVisibilityChange = (): void => {
      if (!pending || isHidden()) return;
      pending = false;
      scheduler.request();
    };

    const unsubscribe = client.subscribe(onEvent);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      scheduler.dispose();
    };
  }, []);
}
