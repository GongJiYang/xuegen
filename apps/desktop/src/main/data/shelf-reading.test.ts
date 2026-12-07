// @vitest-environment node
// `shelfReadingCall` maps each 读书重设计 request to its script and argument list.
import { describe, expect, it } from "vitest";
import { shelfReadingCall } from "./shelf-reading.js";

describe("shelfReadingCall", () => {
  const vault = "/vault";
  const BOOKSHELF = "reading/bookshelf.mjs";
  const PAPERS = "reading/papers.mjs";

  it("shelf.mode sets the reading mode with the renderer's today", () => {
    expect(
      shelfReadingCall(vault, { kind: "shelf.mode", slug: "epp", mode: "proxy", today: "2026-12-03" }),
    ).toEqual({
      script: BOOKSHELF,
      args: ["mode", vault, "epp", "--set", "proxy", "--today", "2026-12-03", "--json"],
    });
  });

  it("shelf.cards toggles card-making for a book", () => {
    expect(shelfReadingCall(vault, { kind: "shelf.cards", slug: "epp", cards: "on" })).toEqual({
      script: BOOKSHELF,
      args: ["cards", vault, "epp", "--set", "on", "--json"],
    });
  });

  it("shelf.digestShow reads one segment's digest", () => {
    expect(shelfReadingCall(vault, { kind: "shelf.digestShow", slug: "epp", index: 2 })).toEqual({
      script: BOOKSHELF,
      args: ["digest", "show", vault, "epp", "--index", "2", "--json"],
    });
  });

  it("shelf.digestSeen records the digest as seen today", () => {
    expect(
      shelfReadingCall(vault, { kind: "shelf.digestSeen", slug: "epp", index: 2, today: "2026-12-03" }),
    ).toEqual({
      script: BOOKSHELF,
      args: ["digest", "seen", vault, "epp", "--index", "2", "--today", "2026-12-03", "--json"],
    });
  });

  it("shelf.outline asks for the book's segments, toc and digests", () => {
    expect(
      shelfReadingCall(vault, { kind: "shelf.outline", slug: "epp", today: "2026-12-03" }),
    ).toEqual({
      script: BOOKSHELF,
      args: ["outline", vault, "epp", "--today", "2026-12-03", "--json"],
    });
  });

  it("papers.list lists inbox and done papers", () => {
    expect(shelfReadingCall(vault, { kind: "papers.list" })).toEqual({
      script: PAPERS,
      args: ["list", vault, "--json"],
    });
  });

  it("papers.priority sets a paper's priority", () => {
    expect(
      shelfReadingCall(vault, { kind: "papers.priority", slug: "p", priority: "high" }),
    ).toEqual({
      script: PAPERS,
      args: ["priority", vault, "p", "--set", "high", "--json"],
    });
  });

  it("papers.cards toggles card-making for a paper", () => {
    expect(shelfReadingCall(vault, { kind: "papers.cards", slug: "p", cards: "off" })).toEqual({
      script: PAPERS,
      args: ["cards", vault, "p", "--set", "off", "--json"],
    });
  });

  it("papers.drop marks a paper as not-to-read", () => {
    expect(shelfReadingCall(vault, { kind: "papers.drop", slug: "p" })).toEqual({
      script: PAPERS,
      args: ["drop", vault, "p", "--json"],
    });
  });

  it("papers.show reads one paper with its digest", () => {
    expect(shelfReadingCall(vault, { kind: "papers.show", slug: "p" })).toEqual({
      script: PAPERS,
      args: ["show", vault, "p", "--json"],
    });
  });
});
