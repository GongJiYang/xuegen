import { useEffect, useRef, useState } from "react";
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

export function useWikiPage(path: string | null): AsyncState<WikiPageText> | null {
  const key = path ?? "";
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
