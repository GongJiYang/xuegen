import { useEffect, useRef, useState } from "react";
import { errorState, type AsyncState } from "../board/state.js";
import * as client from "../client.js";

export type BookPageText = {
  label: string;
  text: string;
  from: number;
  to: number;
};

interface Loaded {
  key: string;
  value: AsyncState<BookPageText>;
}

function noBook(): AsyncState<BookPageText> {
  return errorState("invalid-request", "这门课没有链书");
}

export function useBookPage(
  course: string | null,
  from: number,
  to: number,
): AsyncState<BookPageText> {
  const key = course === null ? "null" : `${course}:${from}:${to}`;
  const [loaded, setLoaded] = useState<Loaded>(() => ({ key, value: { status: "loading" } }));
  const request = useRef(0);

  useEffect(() => {
    const ticket = (request.current += 1);
    if (course !== null) {
      void client.data({ kind: "shelf.pageText", course, from, to }).then((result) => {
        if (ticket !== request.current) return;
        const value: AsyncState<BookPageText> = result.ok
          ? {
              status: "ready",
              value: {
                label: result.data.label,
                text: result.data.text,
                from: result.data.from,
                to: result.data.to,
              },
            }
          : errorState(result.code, result.error);
        setLoaded({ key, value });
      });
    }
    return () => {
      if (request.current === ticket) request.current += 1;
    };
  }, [course, from, key, to]);

  if (course === null) return noBook();
  if (loaded.key !== key) return { status: "loading" };
  return loaded.value;
}
