/**
 * 读一份讲义或原文（#414 4/4）的正文。
 *
 * 讲义与原文都存在库里，经 `wiki.read` 读；`text` 去掉开头 frontmatter，
 * 呈现层只关心正文。路径为 null 时不发请求。
 */

import { useEffect, useState } from "react";
import * as client from "../client.js";

export type LectureTextStatus = "idle" | "loading" | "ready" | "error";

export interface LectureText {
  status: LectureTextStatus;
  text: string;
}

const FRONTMATTER = /^---\n[\s\S]*?\n---\n?/;

/** The page body without its leading YAML frontmatter. */
export function stripLectureFrontmatter(markdown: string): string {
  return markdown.replace(FRONTMATTER, "");
}

interface Loaded {
  path: string | null;
  status: "ready" | "error";
  text: string;
}

const EMPTY: Loaded = { path: null, status: "ready", text: "" };

export function useLectureText(path: string | null): LectureText {
  const [loaded, setLoaded] = useState<Loaded>(EMPTY);
  useEffect(() => {
    if (path === null) return;
    let live = true;
    void client.data({ kind: "wiki.read", path }).then((result) => {
      if (!live) return;
      setLoaded(
        result.ok
          ? { path, status: "ready", text: stripLectureFrontmatter(result.data.markdown) }
          : { path, status: "error", text: "" },
      );
    });
    return () => {
      live = false;
    };
  }, [path]);
  if (path === null) return { status: "idle", text: "" };
  if (loaded.path !== path) return { status: "loading", text: "" };
  return { status: loaded.status, text: loaded.text };
}
