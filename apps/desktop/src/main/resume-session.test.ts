import { describe, expect, it } from "vitest";
import type { AgentToHostMessage, SessionRole } from "../shared/protocol.js";
import { rememberResumeSession, resumeSessionEnv, type ResumeSession } from "./resume-session.js";

const COURSE: SessionRole = { kind: "course", slug: "ctm" };
const BOOK: SessionRole = { kind: "book", slug: "epp" };

function snapshot(
  type: "ready" | "state",
  sessionFile: string | null,
  role: SessionRole = COURSE,
): AgentToHostMessage {
  const state = {
    cwd: "/tmp",
    model: null,
    sessionFile,
    sessionId: "s1",
    role,
    streaming: false,
    queuedFollowUps: 0,
    thinkingLevel: null,
    thinkingLevels: [],
  };
  return type === "ready" ? { type, state, models: { models: [] } } : { type, state };
}

describe("rememberResumeSession", () => {
  it("has nothing before any ready or state arrives", () => {
    expect(rememberResumeSession(null, { type: "agent-status", status: "ready" })).toBeNull();
    expect(rememberResumeSession(null, { type: "history", messages: [] })).toBeNull();
  });

  it("remembers the session file and role from ready and state, keeping the latest", () => {
    const ready = rememberResumeSession(null, snapshot("ready", "/home/sessions/a.jsonl"));
    expect(ready).toEqual({ sessionFile: "/home/sessions/a.jsonl", role: COURSE });
    const state = rememberResumeSession(ready, snapshot("state", "/home/sessions/b.jsonl", BOOK));
    expect(state).toEqual({ sessionFile: "/home/sessions/b.jsonl", role: BOOK });
    expect(resumeSessionEnv(state)).toBe(
      JSON.stringify({ sessionFile: "/home/sessions/b.jsonl", role: BOOK }),
    );
  });

  it("follows a session switch", () => {
    const first = rememberResumeSession(null, snapshot("ready", "/home/sessions/a.jsonl"));
    const switched = rememberResumeSession(first, snapshot("state", "/home/sessions/c.jsonl"));
    expect(switched?.sessionFile).toBe("/home/sessions/c.jsonl");
  });

  it("leaves out the file when sessionFile is null", () => {
    const remembered = rememberResumeSession(null, snapshot("ready", null, BOOK));
    expect(remembered).toEqual({ role: BOOK });
    expect(remembered).not.toHaveProperty("sessionFile");
    expect(JSON.parse(resumeSessionEnv(remembered) ?? "{}")).toEqual({ role: BOOK });
  });

  it("has no env value before anything was remembered", () => {
    expect(resumeSessionEnv(null)).toBeUndefined();
    expect(resumeSessionEnv({ role: COURSE } as ResumeSession)).toBe(JSON.stringify({ role: COURSE }));
  });
});
