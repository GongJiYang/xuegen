// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionRole } from "../shared/protocol.js";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { createXuegenSession, type CreateXuegenSessionOptions } from "./session.js";
import { RESUME_SESSION_ENV } from "./resume-session.js";
import { startAgentSession } from "./start-session.js";

let root: string;
let home: string;
let cwd: string;
let opened: AgentSession[] = [];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "xuegen-start-"));
  home = join(root, "home");
  cwd = join(root, "vault");
  mkdirSync(sessionDir(), { recursive: true });
  mkdirSync(cwd, { recursive: true });
  process.env.XUEGEN_HOME = home;
  process.env.XUEGEN_DESKTOP_CWD = cwd;
  process.env.XUEGEN_SANDBOX = "off";
  opened = [];
});

afterEach(() => {
  for (const session of opened) session.dispose();
  delete process.env.XUEGEN_HOME;
  delete process.env.XUEGEN_DESKTOP_CWD;
  delete process.env.XUEGEN_SANDBOX;
  delete process.env[RESUME_SESSION_ENV];
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

function sessionDir(): string {
  const encoded = `--${resolve(cwd).replace(/^[/\\]/, "").replace(/[/\\:]/g, "-")}--`;
  return join(home, "sessions", encoded);
}

function sessionPath(name: string): string {
  return join(sessionDir(), name);
}

function envWith(sessionFile: string, role: SessionRole): NodeJS.ProcessEnv {
  return { ...process.env, [RESUME_SESSION_ENV]: JSON.stringify({ sessionFile, role }) };
}

function writeHeader(file: string, id = "saved"): void {
  const header = JSON.stringify({
    type: "session",
    version: 3,
    id,
    timestamp: "2026-11-17T09:00:00.000Z",
    cwd,
  });
  const message = JSON.stringify({
    type: "message",
    id: "m1",
    parentId: null,
    timestamp: "2026-11-17T09:00:01.000Z",
    message: { role: "user", content: [{ type: "text", text: "开始今天的课" }] },
  });
  writeFileSync(file, `${header}\n${message}\n`);
}

describe("startAgentSession", () => {
  it("opens the remembered existing session file with its role", async () => {
    const file = sessionPath("saved.jsonl");
    writeHeader(file);
    const env = envWith(file, { kind: "course", slug: "ctm" });
    const bundle = await startAgentSession(env, home);
    opened.push(bundle.session);
    expect(bundle.session.sessionFile).toBe(file);
    expect(bundle.role).toEqual({ kind: "course", slug: "ctm" });
    expect(bundle.session.sessionId).toBe("saved");
    expect(env[RESUME_SESSION_ENV]).toBeUndefined();
  });

  it("opens a missing remembered path at that same path with the role for each kind", async () => {
    const roles: Array<{ name: string; role: SessionRole }> = [
      { name: "course", role: { kind: "course", slug: "ctm" } },
      { name: "book", role: { kind: "book", slug: "epp" } },
      { name: "domain", role: { kind: "domain", subject: "discrete-math" } },
      { name: "free", role: { kind: "free" } },
    ];
    for (const { name, role } of roles) {
      const file = sessionPath(`${name}.jsonl`);
      const bundle = await startAgentSession(envWith(file, role), home);
      opened.push(bundle.session);
      expect(bundle.session.sessionFile).toBe(file);
      expect(bundle.role).toEqual(role);
      expect(
        bundle.session.sessionManager.getBranch().some((entry) => entry.type === "message"),
      ).toBe(false);
    }
  });

  it("falls back to the recent session when opening the remembered one throws", async () => {
    const recent = sessionPath("recent.jsonl");
    writeHeader(recent, "recent");
    const missing = sessionPath("broken.jsonl");
    const calls: CreateXuegenSessionOptions[] = [];
    const create: typeof createXuegenSession = async (options = {}) => {
      calls.push(options);
      if (options.sessionFile !== undefined) throw new Error("cannot open");
      return createXuegenSession(options);
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const bundle = await startAgentSession(envWith(missing, { kind: "course", slug: "ctm" }), home, create);
    opened.push(bundle.session);
    expect(calls[0]).toEqual({
      continueRecent: false,
      sessionFile: missing,
      role: { kind: "course", slug: "ctm" },
    });
    expect(calls[1]).toEqual({ continueRecent: true });
    expect(bundle.session.sessionFile).toBe(recent);
    expect(error).toHaveBeenCalled();
  });

  it("starts the recent session when there is no resume value", async () => {
    const recent = sessionPath("recent.jsonl");
    writeHeader(recent, "recent");
    const bundle = await startAgentSession({ ...process.env }, home);
    opened.push(bundle.session);
    expect(bundle.session.sessionFile).toBe(recent);
  });

  it("ignores a malformed resume value and starts the recent session", async () => {
    const recent = sessionPath("recent.jsonl");
    writeHeader(recent, "recent");
    const bundle = await startAgentSession({ ...process.env, [RESUME_SESSION_ENV]: "broken" }, home);
    opened.push(bundle.session);
    expect(bundle.session.sessionFile).toBe(recent);
  });
});
