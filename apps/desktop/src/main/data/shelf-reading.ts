import type { ShelfReadingRequest } from "../../shared/shelf-reading.js";
import { assertNever } from "../../shared/protocol.js";

/**
 * 读书重设计（12-03）请求 → 脚本调用：书的读法 / 做卡 / 代读要点走 `bookshelf.mjs`，
 * 论文走 `papers.mjs`。日期都由 renderer 传入，这里不补 `--today`。
 */
export function shelfReadingCall(
  vault: string,
  request: ShelfReadingRequest,
): { script: string; args: string[] } {
  const BOOKSHELF = "reading/bookshelf.mjs";
  const PAPERS = "reading/papers.mjs";
  switch (request.kind) {
    case "shelf.mode":
      return {
        script: BOOKSHELF,
        args: ["mode", vault, request.slug, "--set", request.mode, "--today", request.today, "--json"],
      };
    case "shelf.cards":
      return { script: BOOKSHELF, args: ["cards", vault, request.slug, "--set", request.cards, "--json"] };
    case "shelf.digestShow":
      return {
        script: BOOKSHELF,
        args: ["digest", "show", vault, request.slug, "--index", String(request.index), "--json"],
      };
    case "shelf.digestSeen":
      return {
        script: BOOKSHELF,
        args: [
          "digest",
          "seen",
          vault,
          request.slug,
          "--index",
          String(request.index),
          "--today",
          request.today,
          "--json",
        ],
      };
    case "shelf.outline":
      return {
        script: BOOKSHELF,
        args: ["outline", vault, request.slug, "--today", request.today, "--json"],
      };
    case "papers.list":
      return { script: PAPERS, args: ["list", vault, "--json"] };
    case "papers.priority":
      return {
        script: PAPERS,
        args: ["priority", vault, request.slug, "--set", request.priority, "--json"],
      };
    case "papers.cards":
      return { script: PAPERS, args: ["cards", vault, request.slug, "--set", request.cards, "--json"] };
    case "papers.drop":
      return { script: PAPERS, args: ["drop", vault, request.slug, "--json"] };
    case "papers.show":
      return { script: PAPERS, args: ["show", vault, request.slug, "--json"] };
    default:
      return assertNever(request);
  }
}
