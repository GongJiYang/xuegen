/**
 * 读一份讲义或原文（#414 4/4）的正文。
 *
 * 讲义与原文都存在库里，经 `wiki.read` 读；`text` 去掉开头 frontmatter 和开头的一级标题，
 * 呈现层只关心正文（标题已由阅读区的标题行显示）。路径为 null 时不发请求。
 */

import { useEffect, useState } from "react";
import * as client from "../client.js";
import { useVaultReload } from "../board/reload-registry.js";

export type LectureTextStatus = "idle" | "loading" | "ready" | "error";

export interface LectureText {
  status: LectureTextStatus;
  text: string;
}

const FRONTMATTER = /^---\n[\s\S]*?\n---\n?/;
const LEADING_H1 = /^\n*#[ \t][^\n]*\n*/;

/** The page body without its leading YAML frontmatter and level-one heading. */
export function stripLectureFrontmatter(markdown: string): string {
  return markdown.replace(FRONTMATTER, "").replace(LEADING_H1, "");
}

interface Loaded {
  path: string | null;
  status: "ready" | "error";
  text: string;
}

const EMPTY: Loaded = { path: null, status: "ready", text: "" };

export function useLectureText(path: string | null): LectureText {
  const [loaded, setLoaded] = useState<Loaded>(EMPTY);
  const [version, setVersion] = useState(0);
  useVaultReload(() => setVersion((current) => current + 1));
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
  }, [path, version]);
  if (path === null) return { status: "idle", text: "" };
  if (loaded.path !== path) return { status: "loading", text: "" };
  return { status: loaded.status, text: loaded.text };
}
