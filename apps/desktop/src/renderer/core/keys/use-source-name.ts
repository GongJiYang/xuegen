import { useEffect, useRef, useState } from "react";
import { DEFAULT_SOURCE_NAMES, type KeysOverview } from "@shared/model-sources.js";
import { data } from "../client.js";
import { sourceLabels } from "./view.js";

export function useSourceName(provider: string | undefined): string | null {
  const [overview, setOverview] = useState<KeysOverview | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!provider) return;
    void data({ kind: "keys.overview" }).then((result) => {
      if (!alive.current || !result.ok) return;
      setOverview(result.data);
    });
  }, [provider]);
  if (!provider) return null;
  return sourceLabels(overview)[provider] ?? DEFAULT_SOURCE_NAMES[provider] ?? provider;
}
