// @vitest-environment node
/**
 * `createXuegenSession`: the role chosen when the session opens decides which
 * skills load and which role sentence joins the system prompt, including a
 * session restored from a transcript file whose role is inferred.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createXuegenSession } from "./session.js";
import type { AgentSession } from "@earendil-works/pi-coding-agent";

let root: string;
let home: string;
let cwd: string;
let session: AgentSession | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "xuegen-session-"));
  home = join(root, "home");
  cwd = join(root, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(cwd, { recursive: true });
  process.env.XUEGEN_HOME = home;
  process.env.XUEGEN_DESKTOP_CWD = cwd;
  process.env.XUEGEN_SANDBOX = "off";
});

afterEach(() => {
  session?.dispose();
  session = undefined;
  delete process.env.XUEGEN_HOME;
  delete process.env.XUEGEN_DESKTOP_CWD;
  delete process.env.XUEGEN_SANDBOX;
  rmSync(root, { recursive: true, force: true });
});

/** Install a personal skill under `<home>/skills/<name>`. */
function personalSkill(name: string): void {
  const dir = join(home, "skills", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: personal skill\n---\n`);
}

function loadedSkills(agentSession: AgentSession): string[] {
  return agentSession.resourceLoader
    .getSkills()
    .skills.map((skill) => skill.name)
    .sort();
}

describe("createXuegenSession: role decides skills and system prompt", () => {
  it("loads only the course skills and adds the course sentence", async () => {
    personalSkill("my-own-skill");
    const bundle = await createXuegenSession({
      continueRecent: false,
      role: { kind: "course", slug: "ctm" },
    });
    session = bundle.session;
    expect(loadedSkills(session)).toEqual(["course", "diagram", "lecture-notes", "my-own-skill", "teach", "wiki-save"]);
    expect(session.systemPrompt).toContain("本会话是课程会话（课程 ctm）");
  });

  it("infers a restored transcript's role before loading resources", async () => {
    const sessions = join(home, "sessions");
    mkdirSync(sessions, { recursive: true });
    const file = join(sessions, "ctm.jsonl");
    const header = JSON.stringify({
      type: "session",
      version: 3,
      id: "test-ctm",
      timestamp: "2026-11-17T09:00:00.000Z",
      cwd,
    });
    const message = JSON.stringify({
      type: "message",
      message: { role: "user", content: [{ type: "text", text: "开课\n⟦xuegen:open|ctm|CTM⟧" }] },
    });
    writeFileSync(file, `${header}\n${message}\n`);

    const bundle = await createXuegenSession({ continueRecent: false, sessionFile: file });
    session = bundle.session;
    expect(bundle.role).toEqual({ kind: "course", slug: "ctm" });
    expect(loadedSkills(session)).toEqual(["course", "diagram", "lecture-notes", "teach", "wiki-save"]);
    expect(session.systemPrompt).toContain("本会话是课程会话（课程 ctm）");
  });
});
