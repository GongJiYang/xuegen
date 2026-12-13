import { useEffect, useState } from "react";
import type { AgentToHostMessage } from "@shared/protocol.js";
import * as client from "../client.js";

export function useBusySessions(): readonly string[] {
  const [sessionFiles, setSessionFiles] = useState<readonly string[]>([]);
  useEffect(() => {
    const unsubscribe = client.subscribe((event: AgentToHostMessage) => {
      if (event.type === "busy-sessions") setSessionFiles(event.sessionFiles);
    });
    return unsubscribe;
  }, []);
  return sessionFiles;
}
