import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RESUME_SESSION_ENV, parseResumeSession, takeResumeSession } from "./resume-session.js";

let root: string;
let home: string;
let sessions: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "xuegen-resume-"));
  home = join(root, "home");
  sessions = join(home, "sessions", "--vault--");
  mkdirSync(sessions, { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function file(name = "course.jsonl"): string {
  return join(sessions, name);
}

describe("parseResumeSession", () => {
  it("accepts a valid session file and role", () => {
    expect(
      parseResumeSession(
        JSON.stringify({ sessionFile: file(), role: { kind: "course", slug: "ctm" } }),
        home,
      ),
    ).toEqual({ sessionFile: file(), role: { kind: "course", slug: "ctm" } });
  });

  it("accepts a session path that does not exist yet", () => {
    const missing = file("unsaved.jsonl");
    expect(
      parseResumeSession(JSON.stringify({ sessionFile: missing, role: { kind: "book", slug: "epp" } }), home),
    ).toEqual({ sessionFile: missing, role: { kind: "book", slug: "epp" } });
  });

  it("returns null for malformed JSON and wrong shapes without throwing", () => {
    expect(parseResumeSession(undefined, home)).toBeNull();
    expect(parseResumeSession("", home)).toBeNull();
    expect(parseResumeSession("not json", home)).toBeNull();
    expect(parseResumeSession("[]", home)).toBeNull();
    expect(parseResumeSession(JSON.stringify({ role: { kind: "free" } }), home)).toBeNull();
    expect(parseResumeSession(JSON.stringify({ sessionFile: 3, role: { kind: "free" } }), home)).toBeNull();
  });

  it("returns null for an invalid role", () => {
    expect(
      parseResumeSession(JSON.stringify({ sessionFile: file(), role: { kind: "course", slug: "Bad Slug" } }), home),
    ).toBeNull();
    expect(
      parseResumeSession(JSON.stringify({ sessionFile: file(), role: { kind: "unknown" } }), home),
    ).toBeNull();
    expect(parseResumeSession(JSON.stringify({ sessionFile: file(), role: null }), home)).toBeNull();
  });

  it("returns null for a path outside the sessions directory", () => {
    const outside = join(root, "outside.jsonl");
    writeFileSync(outside, "{}\n");
    expect(
      parseResumeSession(JSON.stringify({ sessionFile: outside, role: { kind: "free" } }), home),
    ).toBeNull();
    expect(
      parseResumeSession(
        JSON.stringify({ sessionFile: join(home, "sessions", "..", "outside.jsonl"), role: { kind: "free" } }),
        home,
      ),
    ).toBeNull();
    expect(
      parseResumeSession(JSON.stringify({ sessionFile: join(sessions, "x.txt"), role: { kind: "free" } }), home),
    ).toBeNull();
  });

  it("returns null for a symlink escaping the sessions directory", () => {
    const outside = join(root, "outside.jsonl");
    writeFileSync(outside, "{}\n");
    const link = join(sessions, "escape.jsonl");
    symlinkSync(outside, link);
    expect(
      parseResumeSession(JSON.stringify({ sessionFile: link, role: { kind: "free" } }), home),
    ).toBeNull();
  });

  it("accepts a path under a symlinked sessions directory", () => {
    const linkedRoot = join(root, "real-sessions");
    mkdirSync(join(linkedRoot, "--vault--"), { recursive: true });
    const otherHome = join(root, "other-home");
    mkdirSync(otherHome, { recursive: true });
    symlinkSync(linkedRoot, join(otherHome, "sessions"));
    const target = join(linkedRoot, "--vault--", "missing.jsonl");
    expect(
      parseResumeSession(JSON.stringify({ sessionFile: target, role: { kind: "free" } }), otherHome),
    ).toEqual({ sessionFile: target, role: { kind: "free" } });
  });
});

describe("takeResumeSession", () => {
  it("removes the env var after reading it", () => {
    const env: NodeJS.ProcessEnv = {
      [RESUME_SESSION_ENV]: JSON.stringify({ sessionFile: file(), role: { kind: "free" } }),
      KEEP_ME: "1",
    };
    expect(takeResumeSession(env, home)).toEqual({ sessionFile: file(), role: { kind: "free" } });
    expect(env[RESUME_SESSION_ENV]).toBeUndefined();
    expect(env.KEEP_ME).toBe("1");
  });

  it("still removes a malformed value", () => {
    const env: NodeJS.ProcessEnv = { [RESUME_SESSION_ENV]: "broken" };
    expect(takeResumeSession(env, home)).toBeNull();
    expect(env[RESUME_SESSION_ENV]).toBeUndefined();
  });
});
