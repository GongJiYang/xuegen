// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleDataRequest } from "./handler.js";
import { writesVault } from "./vault-notify.js";
import type { CanvasDoc } from "../../shared/canvas-doc.js";

let dir: string | null = null;
let home: string;
let vault: string;
const originalHome = process.env.XUEGEN_HOME;
const originalToday = process.env.XUEGEN_TODAY;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "xuegen-canvas-channel-"));
  home = join(dir, "home");
  vault = join(dir, "vault");
  mkdirSync(join(home, "trash", "canvases"), { recursive: true });
  mkdirSync(join(vault, "wiki"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  process.env.XUEGEN_HOME = home;
  process.env.XUEGEN_TODAY = "2026-12-22";
});

afterEach(() => {
  process.env.XUEGEN_HOME = originalHome;
  if (originalToday === undefined) delete process.env.XUEGEN_TODAY;
  else process.env.XUEGEN_TODAY = originalToday;
  if (dir !== null) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("canvas.* 数据通道", () => {
  it("create / list / read / patch / trash / trashList / restore 往返", async () => {
    const listed0 = await handleDataRequest({ kind: "canvas.list" });
    expect(listed0).toEqual({ ok: true, data: [] });

    const created = await handleDataRequest({ kind: "canvas.create", title: "第一张", subject: "discrete-math" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const createdData = created.data as { id: string; doc: CanvasDoc };
    expect(createdData.id).toBe("2026-12-22-01");
    expect(createdData.doc.xuegen.title).toBe("第一张");
    expect(existsSync(join(vault, "wiki", "canvases", "2026-12-22-01.canvas"))).toBe(true);

    const listed1 = await handleDataRequest({ kind: "canvas.list" });
    expect(listed1.ok).toBe(true);
    if (listed1.ok) {
      const entries = listed1.data as { id: string; nodes: number; title: string }[];
      expect(entries).toEqual([
        expect.objectContaining({ id: "2026-12-22-01", nodes: 0, title: "第一张" }),
      ]);
    }

    const patched = await handleDataRequest({
      kind: "canvas.patch",
      id: "2026-12-22-01",
      patch: {
        addNodes: [
          { id: "a", type: "text", x: 1, y: 2, width: 100, height: 50, text: "甲", xuegen: { kind: "note" } },
        ],
      },
    });
    expect(patched.ok).toBe(true);
    if (patched.ok) {
      const data = patched.data as { changed: boolean; doc: CanvasDoc };
      expect(data.changed).toBe(true);
      expect(data.doc.nodes.map((item) => item.id)).toEqual(["a"]);
    }

    const read = await handleDataRequest({ kind: "canvas.read", id: "2026-12-22-01" });
    expect(read.ok).toBe(true);
    if (read.ok) expect((read.data as CanvasDoc).nodes).toHaveLength(1);

    const trashed = await handleDataRequest({ kind: "canvas.trash", id: "2026-12-22-01" });
    expect(trashed.ok).toBe(true);
    const trashedList = await handleDataRequest({ kind: "canvas.trashList" });
    expect(trashedList.ok).toBe(true);
    if (trashedList.ok) {
      expect((trashedList.data as { id: string }[]).map((item) => item.id)).toEqual(["2026-12-22-01"]);
    }

    const restored = await handleDataRequest({ kind: "canvas.restore", id: "2026-12-22-01" });
    expect(restored.ok).toBe(true);
    expect(existsSync(join(vault, "wiki", "canvases", "2026-12-22-01.canvas"))).toBe(true);
  });

  it("canvas.create 带 type 时写进文件，不带时不写 type 也不写 plugins", async () => {
    const typed = await handleDataRequest({
      kind: "canvas.create",
      title: "笔记",
      subject: null,
      type: "note",
    });
    if (!typed.ok) throw new Error(typed.error);
    const typedId = (typed.data as { id: string }).id;
    const typedRaw = JSON.parse(
      readFileSync(join(vault, "wiki", "canvases", `${typedId}.canvas`), "utf8"),
    ) as { xuegen: Record<string, unknown> };
    expect(typedRaw.xuegen.type).toBe("note");
    expect(typedRaw.xuegen).not.toHaveProperty("plugins");
    const plain = await handleDataRequest({ kind: "canvas.create", title: "旧样", subject: null });
    if (!plain.ok) throw new Error(plain.error);
    const plainId = (plain.data as { id: string }).id;
    const plainRaw = JSON.parse(
      readFileSync(join(vault, "wiki", "canvases", `${plainId}.canvas`), "utf8"),
    ) as { xuegen: Record<string, unknown> };
    expect(plainRaw.xuegen).not.toHaveProperty("type");
    expect(plainRaw.xuegen).not.toHaveProperty("plugins");
    expect(plainRaw.xuegen.worked).toBe(plainRaw.xuegen.updated);
  });

  it("库未配置返回 vault-missing；坏文件返回失败原因", async () => {
    process.env.XUEGEN_HOME = join(dir as string, "missing-home");
    mkdirSync(process.env.XUEGEN_HOME, { recursive: true });
    const missing = await handleDataRequest({ kind: "canvas.list" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.code).toBe("vault-missing");

    process.env.XUEGEN_HOME = home;
    mkdirSync(join(vault, "wiki", "canvases"), { recursive: true });
    writeFileSync(join(vault, "wiki", "canvases", "broken.canvas"), "{", "utf8");
    const broken = await handleDataRequest({ kind: "canvas.read", id: "broken" });
    expect(broken.ok).toBe(false);
    if (!broken.ok) expect(broken.error.length).toBeGreaterThan(0);
  });

  it("读画布补上 pageOffset，存回文件里没有，改书房页后再读用新的", async () => {
    mkdirSync(join(vault, "wiki", "shelf"), { recursive: true });
    const shelfPath = join(vault, "wiki", "shelf", "epp.md");
    writeFileSync(
      shelfPath,
      ["---", "kind: book", "file: raw/books/epp.pdf", "page_offset: 23", "---", ""].join("\n"),
      "utf8",
    );
    const created = await handleDataRequest({ kind: "canvas.create", title: "PDF", subject: null });
    if (!created.ok) throw new Error(created.error);
    const id = (created.data as { id: string }).id;
    const patched = await handleDataRequest({
      kind: "canvas.patch",
      id,
      patch: {
        addNodes: [
          {
            id: "m1",
            type: "text",
            x: 0,
            y: 0,
            width: 320,
            height: 200,
            xuegen: {
              kind: "material",
              format: "pdf",
              title: "书",
              file: "raw/books/epp.pdf",
              status: "ready",
              sections: [{ id: "s1", level: 1, title: "第一章", from: 281, to: 282 }],
            },
          },
        ],
      },
    });
    expect(patched.ok).toBe(true);
    if (patched.ok) expect((patched.data as { doc: CanvasDoc }).doc.nodes[0]?.xuegen.pageOffset).toBe(23);
    const read = await handleDataRequest({ kind: "canvas.read", id });
    if (!read.ok) throw new Error(read.error);
    expect((read.data as CanvasDoc).nodes[0]?.xuegen.pageOffset).toBe(23);
    const file = readFileSync(join(vault, "wiki", "canvases", `${id}.canvas`), "utf8");
    expect(file).not.toContain("pageOffset");
    writeFileSync(
      shelfPath,
      ["---", "kind: book", "file: raw/books/epp.pdf", "page_offset: 5", "---", ""].join("\n"),
      "utf8",
    );
    const again = await handleDataRequest({ kind: "canvas.read", id });
    if (!again.ok) throw new Error(again.error);
    expect((again.data as CanvasDoc).nodes[0]?.xuegen.pageOffset).toBe(5);
  });

  it("画布写请求计入库变化通知", () => {
    for (const kind of ["canvas.create", "canvas.patch", "canvas.trash", "canvas.restore"] as const) {
      expect(writesVault(kind), kind).toBe(true);
    }
    for (const kind of ["canvas.list", "canvas.read", "canvas.trashList"] as const) {
      expect(writesVault(kind), kind).toBe(false);
    }
  });
});
