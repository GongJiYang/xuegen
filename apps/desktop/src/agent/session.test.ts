// @vitest-environment node
/**
 * `createXuegenSession`: the role chosen when the session opens decides which
 * skills load and which role sentence joins the system prompt, including a
 * session restored from a transcript file whose role is inferred.
 */

import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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

function writeLearning(learning: unknown): void {
  writeFileSync(join(home, "desktop.json"), JSON.stringify({ learning }));
}

describe("createXuegenSession: background sessions", () => {
  it("uses an in-memory course session with only the close tools, and writes no transcript", async () => {
    const sessions = join(home, "sessions");
    const bundle = await createXuegenSession({
      background: { slug: "ctm", record: "2026-12-29-01", lectureText: "这一节的材料" },
    });
    session = bundle.session;
    expect(bundle.role).toEqual({ kind: "course", slug: "ctm" });
    expect(session.sessionFile).toBeUndefined();
    expect(session.getAllTools().map((tool) => tool.name).sort()).toEqual([
      "bash",
      "course_close",
      "edit",
      "find",
      "grep",
      "ls",
      "powershell",
      "read",
      "write",
    ]);
    expect(session.getAllTools().map((tool) => tool.name)).not.toContain("book_pages");
    expect(loadedSkills(session)).toEqual(["course", "diagram", "lecture-notes", "teach", "wiki-save"]);
    expect(session.systemPrompt).toContain("本会话是课程会话（课程 ctm）");
    expect(existsSync(sessions) ? readdirSync(sessions) : []).toEqual([]);
  });

  it("keeps the foreground session and the session list unchanged while a background session runs and closes", async () => {
    const foreground = await createXuegenSession({ continueRecent: false, role: { kind: "free" } });
    const sessions = join(home, "sessions");
    const before = existsSync(sessions) ? readdirSync(sessions).sort() : [];
    const fileBefore = foreground.session.sessionFile;
    const toolsBefore = foreground.session.getAllTools().map((tool) => tool.name).sort();
    expect(toolsBefore).toContain("book_pages");
    const background = await createXuegenSession({
      background: { slug: "ctm", record: "2026-12-29-01", lectureText: "这一节的材料" },
    });
    expect(background.session.sessionFile).toBeUndefined();
    expect(foreground.session.sessionFile).toBe(fileBefore);
    expect(foreground.session.getAllTools().map((tool) => tool.name).sort()).toEqual(toolsBefore);
    const afterOpen = existsSync(sessions) ? readdirSync(sessions).sort() : [];
    expect(afterOpen).toEqual(before);
    background.session.dispose();
    expect(foreground.session.sessionFile).toBe(fileBefore);
    expect(foreground.session.getAllTools().map((tool) => tool.name).sort()).toEqual(toolsBefore);
    const afterClose = existsSync(sessions) ? readdirSync(sessions).sort() : [];
    expect(afterClose).toEqual(before);
    foreground.session.dispose();
  });
});

describe("createXuegenSession: learning settings in the system prompt", () => {
  it("adds the changed settings for the role after the role sentence", async () => {
    writeLearning({ depth: "deep", points: "few", recall: false, segmentPages: 35 });
    const bundle = await createXuegenSession({
      continueRecent: false,
      role: { kind: "course", slug: "ctm" },
    });
    session = bundle.session;
    expect(session.systemPrompt).toContain(
      "用户的学习设定（优先于技能里的默认做法；用户当场说的、这一科的「讲解偏好」更优先）：",
    );
    expect(session.systemPrompt).toContain("- 讲解往深里走：补上推导、边界情况和反例。");
    expect(session.systemPrompt).toContain("- 今日要点写 3–5 条。");
    expect(session.systemPrompt).toContain("- 开课不出回忆题，直接开讲。");
    expect(session.systemPrompt).not.toContain("- 自己读的书一段最多 35 页。");
    const roleIndex = session.systemPrompt.indexOf("本会话是课程会话（课程 ctm）");
    const learningIndex = session.systemPrompt.indexOf("用户的学习设定");
    expect(roleIndex).toBeGreaterThan(-1);
    expect(learningIndex).toBeGreaterThan(roleIndex);
  });

  it("gives each role only its own settings, and none to a domain session", async () => {
    writeLearning({ depth: "plain", digest: "short", segmentPages: 25, weekly: false });
    const free = await createXuegenSession({ continueRecent: false, role: { kind: "free" } });
    expect(free.session.systemPrompt).toContain("- 讲解用大白话：少用术语，一次只推进一个点。");
    expect(free.session.systemPrompt).not.toContain("代读要点写短一些");
    free.session.dispose();

    const book = await createXuegenSession({ continueRecent: false, role: { kind: "book", slug: "epp" } });
    expect(book.session.systemPrompt).toContain("- 代读要点写短一些，每栏一两句。");
    expect(book.session.systemPrompt).toContain("- 自己读的书一段最多 25 页。");
    book.session.dispose();

    const control = await createXuegenSession({ continueRecent: false, role: { kind: "control" } });
    expect(control.session.systemPrompt).toContain("- 不安排周核实，也不提醒。");
    expect(control.session.systemPrompt).toContain("- 自己读的书一段最多 25 页。");
    expect(control.session.systemPrompt).not.toContain("- 讲解用大白话");
    control.session.dispose();

    const domain = await createXuegenSession({
      continueRecent: false,
      role: { kind: "domain", subject: "discrete-math" },
    });
    session = domain.session;
    expect(domain.session.systemPrompt).not.toContain("用户的学习设定");
  });

  it("keeps the appended prompts byte-identical when nothing was changed", async () => {
    const baseline = await createXuegenSession({ continueRecent: false, role: { kind: "course", slug: "ctm" } });
    const before = baseline.session.systemPrompt;
    baseline.session.dispose();
    writeLearning({ depth: "standard", recall: true, segmentPages: 20 });
    const bundle = await createXuegenSession({ continueRecent: false, role: { kind: "course", slug: "ctm" } });
    session = bundle.session;
    expect(bundle.session.systemPrompt).toBe(before);
  });

  it("treats a missing or broken desktop.json as no settings", async () => {
    writeFileSync(join(home, "desktop.json"), "{broken");
    const bundle = await createXuegenSession({
      continueRecent: false,
      role: { kind: "course", slug: "ctm" },
    });
    session = bundle.session;
    expect(bundle.session.systemPrompt).not.toContain("用户的学习设定");
  });

  it("uses the current settings when resuming an old session", async () => {
    const sessions = join(home, "sessions");
    mkdirSync(sessions, { recursive: true });
    const file = join(sessions, "ctm-old.jsonl");
    const header = JSON.stringify({
      type: "session",
      version: 3,
      id: "test-old",
      timestamp: "2026-11-17T09:00:00.000Z",
      cwd,
    });
    const message = JSON.stringify({
      type: "message",
      message: { role: "user", content: [{ type: "text", text: "开课\n⟦xuegen:open|ctm|CTM⟧" }] },
    });
    writeFileSync(file, `${header}\n${message}\n`);
    writeLearning({ length: "long", afterRead: true });
    const bundle = await createXuegenSession({ continueRecent: false, sessionFile: file });
    session = bundle.session;
    expect(bundle.role).toEqual({ kind: "course", slug: "ctm" });
    expect(session.systemPrompt).toContain("- 每节讲得展开，多给例子。");
    expect(session.systemPrompt).toContain("- 收课时把今天讲到的原书页写进课后读。");
  });
});
