import { useEffect, useRef, useState } from "react";
import type { DataErrorCode } from "@shared/data-protocol.js";
import { errorState, type AsyncState } from "../board/state.js";
import { articleStrings } from "./strings.js";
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

function bookError(code: DataErrorCode, detail: string): AsyncState<BookPageText> {
  if (detail !== "") return { status: "error", code, message: detail };
  const empty = errorState(code, "");
  return { status: "error", code, message: empty.status === "error" ? empty.message : "" };
}

function noBook(): AsyncState<BookPageText> {
  return bookError("invalid-request", articleStrings.noCourse);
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
          : bookError(result.code, result.error);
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
