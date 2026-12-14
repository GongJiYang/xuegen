import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listTrash, purgeTrash, restoreSession, trashSession } from "./session-trash.js";
import { listOtherSessions, listSessions } from "./sessions.js";

const STAMP = "2026-12-01T09-00-00-000Z";
const DAY_MS = 86_400_000;

function transcript(user: string, pin?: string): string {
  const lines = [
    JSON.stringify({ type: "session", cwd: "/tmp" }),
    JSON.stringify({ type: "message", message: { role: "user", content: user } }),
  ];
  if (pin !== undefined) {
    lines.push(
      JSON.stringify({
        type: "message",
        message: { role: "assistant", content: [{ type: "text", text: `今日要点 · ${pin}` }] },
      }),
    );
  }
  return `${lines.join("\n")}\n`;
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

let root: string;
let home: string;
let dir: string;
let other: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "xuegen-trash-"));
  home = join(root, "home");
  dir = join(home, "sessions", "-tmp-x--");
  other = join(home, "sessions", "-tmp-y--");
  mkdirSync(dir, { recursive: true });
  mkdirSync(other, { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function addSession(folder: string, name: string, body: string): string {
  const file = join(folder, name);
  writeFileSync(file, body);
  return file;
}

function readMeta(file: string): { trashedAt: string; from: string } {
  return JSON.parse(readFileSync(`${file}.json`, "utf8")) as { trashedAt: string; from: string };
}

function writeMeta(file: string, trashedAt: string, from: string): void {
  writeFileSync(`${file}.json`, JSON.stringify({ trashedAt, from }));
}

describe("trashSession", () => {
  it("把会话移进 .trash/ 并写下 trashedAt 与原来的绝对路径", () => {
    const file = addSession(dir, `${STAMP}_a.jsonl`, transcript("第一个问题"));
    const result = trashSession(home, file);
    const target = join(dir, ".trash", `${STAMP}_a.jsonl`);

    expect(result).toEqual({ ok: true, file: target });
    expect(existsSync(file)).toBe(false);
    expect(readFileSync(target, "utf8")).toBe(transcript("第一个问题"));
    const meta = readMeta(target);
    expect(meta.from).toBe(file);
    expect(Number.isNaN(Date.parse(meta.trashedAt))).toBe(false);
  });

  it("拒绝会话目录以外的文件", () => {
    const outside = join(root, "别处.jsonl");
    writeFileSync(outside, transcript("别处"));

    expect(trashSession(home, outside)).toEqual({ ok: false, file: outside });
    expect(existsSync(outside)).toBe(true);
  });

  it("拒绝回收站里的文件（不能二次回收）", () => {
    const file = addSession(dir, `${STAMP}_a.jsonl`, transcript("第一个问题"));
    const first = trashSession(home, file);

    expect(trashSession(home, first.file)).toEqual({ ok: false, file: first.file });
    expect(existsSync(first.file)).toBe(true);
  });
});

describe("listTrash", () => {
  it("列出回收站里的会话，标题取要点或第一句，daysLeft 按 30 天算", () => {
    const pinned = addSession(dir, `${STAMP}_a.jsonl`, transcript("讲讲闭包", "离散 D2"));
    const plain = addSession(dir, `${STAMP}_b.jsonl`, transcript("离散的第 3 课"));
    const pinnedFile = trashSession(home, pinned).file;
    const plainFile = trashSession(home, plain).file;
    writeMeta(pinnedFile, daysAgo(5), pinned);
    writeMeta(plainFile, daysAgo(11), plain);

    const entries = listTrash(home, join(dir, `${STAMP}_current.jsonl`));

    expect(entries).toHaveLength(2);
    const byTitle = new Map(entries.map((entry) => [entry.title, entry]));
    expect(byTitle.get("离散 D2")?.file).toBe(pinnedFile);
    expect(byTitle.get("离散 D2")?.daysLeft).toBe(25);
    expect(byTitle.get("离散的第 3 课")?.file).toBe(plainFile);
    expect(byTitle.get("离散的第 3 课")?.daysLeft).toBe(19);
  });

  it("过了 30 天 daysLeft 到 0，不再变负", () => {
    const file = trashSession(home, addSession(dir, `${STAMP}_a.jsonl`, transcript("很久以前"))).file;
    writeMeta(file, daysAgo(45), join(dir, `${STAMP}_a.jsonl`));

    expect(listTrash(home, join(dir, `${STAMP}_current.jsonl`))[0]?.daysLeft).toBe(0);
  });

  it("不列 .trash 里的非会话文件，也不列别的目录的回收站", () => {
    const file = trashSession(home, addSession(dir, `${STAMP}_a.jsonl`, transcript("我的会话"))).file;
    writeFileSync(join(dir, ".trash", "笔记.txt"), "不是会话");
    trashSession(home, addSession(other, `${STAMP}_z.jsonl`, transcript("另一个目录")));

    const entries = listTrash(home, join(dir, `${STAMP}_current.jsonl`));
    expect(entries.map((entry) => entry.file)).toEqual([file]);
  });
});

describe("restoreSession", () => {
  it("恢复回原来的路径并删掉记录", () => {
    const file = addSession(dir, `${STAMP}_a.jsonl`, transcript("要恢复的会话"));
    const trashed = trashSession(home, file).file;

    expect(restoreSession(home, trashed)).toEqual({ ok: true, file });
    expect(readFileSync(file, "utf8")).toBe(transcript("要恢复的会话"));
    expect(existsSync(trashed)).toBe(false);
    expect(existsSync(`${trashed}.json`)).toBe(false);
  });

  it("原路径已有同名文件时加 -restored，不覆盖", () => {
    const file = addSession(dir, `${STAMP}_a.jsonl`, transcript("旧会话"));
    const trashed = trashSession(home, file).file;
    writeFileSync(file, transcript("新会话"));

    const restored = restoreSession(home, trashed);
    const suffixed = join(dir, `${STAMP}_a-restored.jsonl`);

    expect(restored).toEqual({ ok: true, file: suffixed });
    expect(readFileSync(file, "utf8")).toBe(transcript("新会话"));
    expect(readFileSync(suffixed, "utf8")).toBe(transcript("旧会话"));
    expect(existsSync(`${trashed}.json`)).toBe(false);
  });

  it("拒绝不在回收站里的文件", () => {
    const file = addSession(dir, `${STAMP}_a.jsonl`, transcript("还在用"));

    expect(restoreSession(home, file)).toEqual({ ok: false, file });
    expect(existsSync(file)).toBe(true);
  });

  it("记录丢了就不动文件", () => {
    const trashed = trashSession(home, addSession(dir, `${STAMP}_a.jsonl`, transcript("没记录"))).file;
    rmSync(`${trashed}.json`);

    expect(restoreSession(home, trashed)).toEqual({ ok: false, file: trashed });
    expect(existsSync(trashed)).toBe(true);
  });
});

describe("purgeTrash", () => {
  it("删掉超过 30 天的会话和记录，留下没到期的，返回删了几个", () => {
    const old = trashSession(home, addSession(dir, `${STAMP}_old.jsonl`, transcript("旧的"))).file;
    const recent = trashSession(home, addSession(dir, `${STAMP}_new.jsonl`, transcript("新的"))).file;
    const fresh = trashSession(home, addSession(other, `${STAMP}_fresh.jsonl`, transcript("刚删的"))).file;
    writeMeta(old, daysAgo(31), join(dir, `${STAMP}_old.jsonl`));
    writeMeta(recent, daysAgo(29), join(dir, `${STAMP}_new.jsonl`));
    writeMeta(fresh, daysAgo(5), join(other, `${STAMP}_fresh.jsonl`));

    expect(purgeTrash(home, new Date())).toBe(1);
    expect(existsSync(old)).toBe(false);
    expect(existsSync(`${old}.json`)).toBe(false);
    expect(existsSync(recent)).toBe(true);
    expect(existsSync(fresh)).toBe(true);
  });

  it("没有会话目录时返回 0", () => {
    expect(purgeTrash(join(root, "空"), new Date())).toBe(0);
  });
});

describe("会话列表", () => {
  it("listSessions 与 listOtherSessions 都不列回收站里的会话", () => {
    const kept = addSession(dir, `${STAMP}_kept.jsonl`, transcript("留着的会话"));
    trashSession(home, addSession(dir, `${STAMP}_gone.jsonl`, transcript("移走的会话")));
    trashSession(home, addSession(other, `${STAMP}_gone.jsonl`, transcript("别的目录移走的会话")));

    expect(listSessions(home, kept).map((meta) => meta.file)).toEqual([kept]);
    expect(listOtherSessions(home, kept)).toEqual([]);
  });
});
