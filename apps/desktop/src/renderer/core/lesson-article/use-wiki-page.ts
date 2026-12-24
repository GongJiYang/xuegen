import { useEffect, useRef, useState } from "react";
import { useVaultReload } from "../board/reload-registry.js";
import { errorState, type AsyncState } from "../board/state.js";
import { stripTitle } from "../board/terms.js";
import * as client from "../client.js";

export type WikiPageText = {
  title: string;
  markdown: string;
};

interface Loaded {
  key: string;
  value: AsyncState<WikiPageText>;
}

export function useWikiPage(path: string | null, revision = 0): AsyncState<WikiPageText> | null {
  const [version, setVersion] = useState(0);
  useVaultReload(() => setVersion((current) => current + 1));
  const key = `${path ?? ""}\u0000${revision}\u0000${version}`;
  const [loaded, setLoaded] = useState<Loaded>(() => ({ key, value: { status: "loading" } }));
  const request = useRef(0);

  useEffect(() => {
    const ticket = (request.current += 1);
    if (path !== null) {
      void client.data({ kind: "wiki.read", path }).then((result) => {
        if (ticket !== request.current) return;
        const value: AsyncState<WikiPageText> = result.ok
          ? {
              status: "ready",
              value: { title: result.data.title, markdown: stripTitle(result.data.markdown) },
            }
          : errorState(result.code, result.error);
        setLoaded({ key, value });
      });
    }
    return () => {
      if (request.current === ticket) request.current += 1;
    };
  }, [key, path]);

  if (path === null) return null;
  if (loaded.key !== key) return { status: "loading" };
  return loaded.value;
}
