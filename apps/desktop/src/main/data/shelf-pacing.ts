import type { ShelfPacingRequest } from "../../shared/shelf-draft.js";

/** `bookshelf.mjs` arguments for the 书房排书 requests (week / draft list|accept|drop). */
export function shelfPacingArgs(vault: string, request: ShelfPacingRequest): string[] {
  switch (request.kind) {
    case "shelf.week": {
      const args = ["week", vault, "--today", request.today, "--json"];
      if (request.from !== undefined) args.push("--from", request.from);
      return args;
    }
    case "shelf.drafts":
      return ["draft", "list", vault, "--today", request.today, "--json"];
    case "shelf.draftAccept":
      return ["draft", "accept", vault, request.slug, "--option", request.option, "--today", request.today, "--json"];
    case "shelf.draftDrop":
      return ["draft", "drop", vault, request.slug, "--today", request.today, "--json"];
  }
}
