import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CanvasDocNode } from "../shared/canvas-doc.js";
import {
  createCanvas,
  listCanvases,
  listTrashedCanvases,
  patchCanvas,
  readCanvas,
  restoreCanvas,
  trashCanvas,
} from "./canvas-store.js";

const execFileAsync = promisify(execFile);
const TODAY = "2026-12-22";
const NOW = "2026-12-22T09:00:00.000Z";

function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    text: id,
    xuegen: { kind: "note" },
    ...over,
  };
}

let dir: string | null = null;
let vault: string;
let home: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "xuegen-canvas-store-"));
  vault = join(dir, "vault");
  home = join(dir, "home");
  mkdirSync(join(vault, "wiki"), { recursive: true });
  mkdirSync(home, { recursive: true });
});

afterEach(() => {
  if (dir !== null) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("canvas-store 生命周期", () => {
  it("建 → 读 → 改 → 删 → 恢复，写入落在 wiki/canvases/<id>.canvas", () => {
    const created = createCanvas(vault, { title: "第一张", subject: "discrete-math", today: TODAY, now: NOW }, home);
    expect(created.id).toBe("2026-12-22-01");
    expect(created.doc.xuegen.title).toBe("第一张");
    const file = join(vault, "wiki", "canvases", `${created.id}.canvas`);
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8").endsWith("\n")).toBe(true);

    const read = readCanvas(vault, created.id);
    expect(read).toEqual(created.doc);

    const patched = patchCanvas(
      vault,
      created.id,
      { addNodes: [node("a")], addEdges: [] },
      "2026-12-22T10:00:00.000Z",
    );
    expect(patched.changed).toBe(true);
    expect(patched.doc.nodes.map((item) => item.id)).toEqual(["a"]);
    expect(patched.doc.xuegen.updated).toBe("2026-12-22T10:00:00.000Z");
    expect(readCanvas(vault, created.id).nodes).toHaveLength(1);

    const listed = listCanvases(vault);
    expect(listed).toEqual([
      {
        id: created.id,
        title: "第一张",
        subject: "discrete-math",
        type: "note",
        created: NOW,
        updated: "2026-12-22T10:00:00.000Z",
        worked: "2026-12-22T10:00:00.000Z",
        nodes: 1,
      },
    ]);

    const trashed = trashCanvas(vault, home, created.id);
    expect(trashed.id).toBe(created.id);
    expect(existsSync(file)).toBe(false);
    expect(existsSync(join(home, "trash", "canvases", `${created.id}.canvas`))).toBe(true);
    expect(listCanvases(vault)).toEqual([]);
    expect(listTrashedCanvases(home).map((item) => item.id)).toEqual([created.id]);

    const restored = restoreCanvas(vault, home, created.id);
    expect(restored.id).toBe(created.id);
    expect(existsSync(file)).toBe(true);
    expect(readCanvas(vault, created.id).nodes).toHaveLength(1);
    expect(listTrashedCanvases(home)).toEqual([]);
  });

  it("同一天再建顺延编号（避开回收站里的原号）；回收站重名加 -2", () => {
    const first = createCanvas(vault, { title: "一", subject: null, today: TODAY, now: NOW }, home);
    const second = createCanvas(vault, { title: "二", subject: null, today: TODAY, now: NOW }, home);
    expect(first.id).toBe("2026-12-22-01");
    expect(second.id).toBe("2026-12-22-02");

    trashCanvas(vault, home, first.id);
    const again = createCanvas(vault, { title: "又一", subject: null, today: TODAY, now: NOW }, home);
    expect(again.id).toBe("2026-12-22-03");
    writeFileSync(join(vault, "wiki", "canvases", `${first.id}.canvas`), '{"nodes":[],"edges":[]}', "utf8");
    trashCanvas(vault, home, first.id);
    const trashDir = join(home, "trash", "canvases");
    expect(existsSync(join(trashDir, `${first.id}.canvas`))).toBe(true);
    expect(existsSync(join(trashDir, `${first.id}-2.canvas`))).toBe(true);
    expect(listTrashedCanvases(home).map((item) => item.id).sort()).toEqual([first.id, `${first.id}-2`].sort());
  });

  it("恢复时原 id 已被占用就换一个新号恢复，不覆盖", () => {
    const created = createCanvas(vault, { title: "原", subject: null, today: TODAY, now: NOW }, home);
    trashCanvas(vault, home, created.id);
    const target = join(vault, "wiki", "canvases", `${created.id}.canvas`);
    writeFileSync(target, '{"nodes":[],"edges":[]}', "utf8");
    const restored = restoreCanvas(vault, home, created.id);
    expect(restored.id).toBe("2026-12-22-02");
    expect(existsSync(join(vault, "wiki", "canvases", `${restored.id}.canvas`))).toBe(true);
    expect(readFileSync(target, "utf8")).toBe('{"nodes":[],"edges":[]}');
    expect(existsSync(join(home, "trash", "canvases", `${created.id}.canvas`))).toBe(false);
    expect(readCanvas(vault, restored.id).xuegen.title).toBe("原");
  });

  it("新建取号避开回收站里的原号（含 -2 这类后缀）", () => {
    const trashDir = join(home, "trash", "canvases");
    mkdirSync(trashDir, { recursive: true });
    writeFileSync(join(trashDir, `${TODAY}-01-2.canvas`), '{"nodes":[],"edges":[]}', "utf8");
    const created = createCanvas(vault, { title: "新", subject: null, today: TODAY, now: NOW }, home);
    expect(created.id).toBe("2026-12-22-02");
  });

  it("列表带出 created、home: true，普通画布不带", () => {
    const homeCanvas = createCanvas(
      vault,
      { title: "科目", subject: "discrete-math", today: TODAY, now: NOW, home: true },
      home,
    );
    createCanvas(vault, { title: "普通", subject: null, today: TODAY, now: NOW }, home);
    expect(readCanvas(vault, homeCanvas.id).xuegen.home).toBe(true);
    const listed = listCanvases(vault);
    expect(listed.find((item) => item.id === homeCanvas.id)).toMatchObject({ home: true, created: NOW });
    expect(listed.find((item) => item.title === "普通")).toMatchObject({ created: NOW });
    expect(listed.find((item) => item.title === "普通")).not.toHaveProperty("home");
  });

  it("列表带出学完了哪几节；没学完的不带，坏文件也不带", () => {
    const withFinish = createCanvas(vault, { title: "有学完的", subject: "discrete-math", today: TODAY, now: NOW }, home);
    patchCanvas(
      vault,
      withFinish.id,
      {
        lessons: {
          "discrete-math/D10": {
            course: "discrete-math",
            lesson: "D10",
            topic: "强归纳",
            sections: [],
            missing: [],
            at: NOW,
            finish: { record: "2026-12-22-01", at: NOW, undoable: true },
          },
          "discrete-math/D9": {
            course: "discrete-math",
            lesson: "D9",
            topic: "归纳法",
            sections: [],
            missing: [],
            at: NOW,
          },
        },
      },
      NOW,
    );
    const withoutFinish = createCanvas(vault, { title: "没学完的", subject: "discrete-math", today: TODAY, now: NOW }, home);
    patchCanvas(
      vault,
      withoutFinish.id,
      {
        lessons: {
          "discrete-math/D8": {
            course: "discrete-math",
            lesson: "D8",
            topic: "通项",
            sections: [],
            missing: [],
            at: NOW,
          },
        },
      },
      NOW,
    );
    const brokenDir = join(vault, "wiki", "canvases");
    mkdirSync(brokenDir, { recursive: true });
    writeFileSync(join(brokenDir, "broken.canvas"), "{ not json", "utf8");
    const listed = listCanvases(vault);
    expect(listed.find((item) => item.id === withFinish.id)?.finished).toEqual(["discrete-math/D10"]);
    expect(listed.find((item) => item.id === withoutFinish.id)).not.toHaveProperty("finished");
    expect(listed.find((item) => item.id === "broken")).not.toHaveProperty("finished");
  });

  it("新建传了 type 才写 type，不传和以前一样不写 type 也不写 plugins", () => {
    const typed = createCanvas(
      vault,
      { title: "笔记", subject: null, today: TODAY, now: NOW, type: "note" },
      home,
    );
    const typedRaw = JSON.parse(
      readFileSync(join(vault, "wiki", "canvases", `${typed.id}.canvas`), "utf8"),
    ) as { xuegen: Record<string, unknown> };
    expect(typedRaw.xuegen.type).toBe("note");
    expect(typedRaw.xuegen).not.toHaveProperty("plugins");
    const book = createCanvas(
      vault,
      { title: "书", subject: null, today: TODAY, now: NOW, type: "book" },
      home,
    );
    const bookRaw = JSON.parse(
      readFileSync(join(vault, "wiki", "canvases", `${book.id}.canvas`), "utf8"),
    ) as { xuegen: Record<string, unknown> };
    expect(bookRaw.xuegen.type).toBe("book");
    expect(bookRaw.xuegen).not.toHaveProperty("plugins");
    const plain = createCanvas(vault, { title: "旧样", subject: null, today: TODAY, now: NOW }, home);
    const plainRaw = JSON.parse(
      readFileSync(join(vault, "wiki", "canvases", `${plain.id}.canvas`), "utf8"),
    ) as { xuegen: Record<string, unknown> };
    expect(plainRaw.xuegen).not.toHaveProperty("type");
    expect(plainRaw.xuegen).not.toHaveProperty("plugins");
  });

  it("列表带出推出来的类型：空画布 note、放过资料 book、home book、存着 note 又放资料仍 note、坏文件 note", () => {
    const empty = createCanvas(vault, { title: "空", subject: null, today: TODAY, now: NOW }, home);
    const material = createCanvas(vault, { title: "资料", subject: null, today: TODAY, now: NOW }, home);
    patchCanvas(vault, material.id, { addNodes: [node("m1", { xuegen: { kind: "material" } })] }, NOW);
    const homeCanvas = createCanvas(
      vault,
      { title: "科目", subject: "discrete-math", today: TODAY, now: NOW, home: true },
      home,
    );
    const noteWithMaterial = createCanvas(
      vault,
      { title: "笔记放资料", subject: null, today: TODAY, now: NOW, type: "note" },
      home,
    );
    patchCanvas(vault, noteWithMaterial.id, { addNodes: [node("m1", { xuegen: { kind: "material" } })] }, NOW);
    const book = createCanvas(
      vault,
      { title: "书", subject: null, today: TODAY, now: NOW, type: "book" },
      home,
    );
    const dir = join(vault, "wiki", "canvases");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "broken.canvas"), "{ not json", "utf8");
    const listed = listCanvases(vault);
    const typeOf = (id: string): string | undefined => listed.find((item) => item.id === id)?.type;
    expect(typeOf(empty.id)).toBe("note");
    expect(typeOf(material.id)).toBe("book");
    expect(typeOf(homeCanvas.id)).toBe("book");
    expect(typeOf(noteWithMaterial.id)).toBe("note");
    expect(typeOf(book.id)).toBe("book");
    expect(typeOf("broken")).toBe("note");
  });

  it("列表扫一遍目录，每个文件的字节和修改时间都不变", () => {
    const created = createCanvas(vault, { title: "不动", subject: null, today: TODAY, now: NOW }, home);
    patchCanvas(vault, created.id, { plugins: { teach: false, future: true } }, NOW);
    const dir = join(vault, "wiki", "canvases");
    const old = join(dir, "old.canvas");
    const oldText = `${JSON.stringify(
      {
        nodes: [],
        edges: [],
        xuegen: {
          version: 1,
          title: "旧",
          subject: null,
          created: "c",
          updated: "u",
          plugins: { ask: false },
          unknown: "留",
        },
        extraTop: 1,
      },
      null,
      2,
    )}\n`;
    writeFileSync(old, oldText, "utf8");
    const files = [join(dir, `${created.id}.canvas`), old];
    const oldTime = new Date("2026-12-01T00:00:00.000Z");
    for (const file of files) utimesSync(file, oldTime, oldTime);
    const before = files.map((file) => ({ bytes: readFileSync(file), mtimeMs: statSync(file).mtimeMs }));
    listCanvases(vault);
    listCanvases(vault);
    for (const [index, file] of files.entries()) {
      expect(readFileSync(file).equals(before[index]!.bytes), file).toBe(true);
      expect(statSync(file).mtimeMs, file).toBe(before[index]!.mtimeMs);
    }
  });

  it("列表按 updated 倒序，没有 updated 用文件修改时间", () => {
    mkdirSync(join(vault, "wiki", "canvases"), { recursive: true });
    const oldFile = join(vault, "wiki", "canvases", "old-canvas.canvas");
    const newFile = join(vault, "wiki", "canvases", "new-canvas.canvas");
    writeFileSync(oldFile, JSON.stringify({ nodes: [], edges: [], xuegen: { version: 1, title: "旧", subject: null, created: "", updated: "2026-12-20T00:00:00.000Z" } }));
    writeFileSync(newFile, JSON.stringify({ nodes: [], edges: [] }));
    const oldTime = new Date("2026-12-19T00:00:00.000Z");
    utimesSync(oldFile, oldTime, oldTime);
    const newTime = new Date("2026-12-21T00:00:00.000Z");
    utimesSync(newFile, newTime, newTime);
    const listed = listCanvases(vault);
    expect(listed.map((item) => item.id)).toEqual(["new-canvas", "old-canvas"]);
    expect(listed[0]?.updated).toBe(newTime.toISOString());
    expect(listed[1]?.updated).toBe("2026-12-20T00:00:00.000Z");
  });
});

describe("canvas-store 坏文件与边界", () => {
  it("坏文件也列出（broken: true）；read/patch 报原因且不覆盖", () => {
    const dirPath = join(vault, "wiki", "canvases");
    mkdirSync(dirPath, { recursive: true });
    const file = join(dirPath, "broken.canvas");
    writeFileSync(file, "{ not json", "utf8");
    const listed = listCanvases(vault);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe("broken");
    expect(listed[0]?.broken).toBe(true);
    expect(listed[0]?.nodes).toBe(0);
    expect(() => readCanvas(vault, "broken")).toThrow();
    expect(() => patchCanvas(vault, "broken", { title: "改" }, NOW)).toThrow();
    expect(readFileSync(file, "utf8")).toBe("{ not json");
  });

  it("非法 id、路径越界、目录或文件软链都拒绝", () => {
    for (const id of ["../x", "a/b", "", "..", "Bad_Name"]) {
      expect(() => readCanvas(vault, id), id).toThrow();
      expect(() => createCanvas(vault, { title: "x", subject: null, today: "../x", now: NOW }, home), id).toThrow();
    }
    const outside = join(dir as string, "outside");
    mkdirSync(outside, { recursive: true });
    writeFileSync(join(outside, "x.canvas"), JSON.stringify({ nodes: [], edges: [] }));
    mkdirSync(join(vault, "wiki"), { recursive: true });
    symlinkSync(outside, join(vault, "wiki", "canvases"), "dir");
    expect(() => listCanvases(vault)).toThrow();
    expect(() => createCanvas(vault, { title: "x", subject: null, today: TODAY, now: NOW }, home)).toThrow();
  });

  it("画布文件本身软链到库外也拒绝", () => {
    const canvases = join(vault, "wiki", "canvases");
    mkdirSync(canvases, { recursive: true });
    const outside = join(dir as string, "outside.canvas");
    writeFileSync(outside, JSON.stringify({ nodes: [], edges: [] }));
    symlinkSync(outside, join(canvases, "escape.canvas"));
    expect(() => readCanvas(vault, "escape")).toThrow();
  });

  it("没有变化不写盘（mtime 不变）", async () => {
    const created = createCanvas(vault, { title: "不动", subject: null, today: TODAY, now: NOW }, home);
    patchCanvas(vault, created.id, { addNodes: [node("a")] }, NOW);
    const file = join(vault, "wiki", "canvases", `${created.id}.canvas`);
    const before = statSync(file).mtimeMs;
    const beforeText = readFileSync(file, "utf8");
    await new Promise((resolve) => setTimeout(resolve, 30));
    const result = patchCanvas(vault, created.id, { addNodes: [node("a")] }, "2026-12-22T12:00:00.000Z");
    expect(result.changed).toBe(false);
    expect(statSync(file).mtimeMs).toBe(before);
    expect(readFileSync(file, "utf8")).toBe(beforeText);
  });

  it("遗留锁（超过 10 秒）删掉重来；新锁占着时报「画布正在被另一处写，稍后再试」", () => {
    const created = createCanvas(vault, { title: "锁", subject: null, today: TODAY, now: NOW }, home);
    const canvases = join(vault, "wiki", "canvases");
    const lock = join(canvases, `.${created.id}.lock`);
    writeFileSync(lock, "123");
    const old = new Date(Date.now() - 15_000);
    utimesSync(lock, old, old);
    const patched = patchCanvas(vault, created.id, { addNodes: [node("a")] }, NOW);
    expect(patched.changed).toBe(true);
    expect(existsSync(lock)).toBe(false);

    writeFileSync(lock, "123");
    try {
      expect(() => patchCanvas(vault, created.id, { addNodes: [node("b")] }, NOW)).toThrow(
        "画布正在被另一处写，稍后再试",
      );
    } finally {
      rmSync(lock, { force: true });
    }
  });

  it("两个子进程同时各写 50 个节点，最后 100 个都在", async () => {
    const created = createCanvas(vault, { title: "并发", subject: null, today: TODAY, now: NOW }, home);
    const script = [
      'import { patchCanvas } from "./src/agent/canvas-store.ts";',
      "const vault = process.env.CANVAS_TEST_VAULT;",
      "const id = process.env.CANVAS_TEST_ID;",
      "const prefix = process.env.CANVAS_TEST_PREFIX;",
      "for (let i = 0; i < 50; i += 1) {",
      "  patchCanvas(vault, id, { addNodes: [{ id: `${prefix}-${i}`, type: \"text\", x: i, y: i, width: 100, height: 50, text: `${prefix}${i}`, xuegen: { kind: \"note\" } }] }, \"2026-12-22T10:00:00.000Z\");",
      "}",
    ].join("\n");
    const runChild = (prefix: string): Promise<{ stdout: string; stderr: string }> =>
      execFileAsync(process.execPath, ["--import", "tsx", "-e", script], {
        cwd: process.cwd(),
        env: { ...process.env, CANVAS_TEST_VAULT: vault, CANVAS_TEST_ID: created.id, CANVAS_TEST_PREFIX: prefix },
        timeout: 20_000,
      });
    await Promise.all([runChild("p1"), runChild("p2")]);
    const doc = readCanvas(vault, created.id);
    expect(doc.nodes).toHaveLength(100);
    expect(new Set(doc.nodes.map((item) => item.id)).size).toBe(100);
  }, 25_000);

  it("两个子进程同时各改自己节点并 raiseNodes，两个修改都保留且顺序写回一致", async () => {
    const created = createCanvas(vault, { title: "并发浮上", subject: null, today: TODAY, now: NOW }, home);
    patchCanvas(vault, created.id, { addNodes: [node("p1-n"), node("p2-n")] }, NOW);
    const script = [
      'import { patchCanvas } from "./src/agent/canvas-store.ts";',
      "const vault = process.env.CANVAS_TEST_VAULT;",
      "const id = process.env.CANVAS_TEST_ID;",
      "const nodeId = process.env.CANVAS_TEST_NODE;",
      "for (let i = 0; i < 20; i += 1) {",
      "  patchCanvas(vault, id, { setNodes: [{ id: nodeId, x: i, y: i }], raiseNodes: [nodeId] }, \"2026-12-22T10:00:00.000Z\");",
      "}",
    ].join("\n");
    const runChild = (nodeId: string): Promise<{ stdout: string; stderr: string }> =>
      execFileAsync(process.execPath, ["--import", "tsx", "-e", script], {
        cwd: process.cwd(),
        env: { ...process.env, CANVAS_TEST_VAULT: vault, CANVAS_TEST_ID: created.id, CANVAS_TEST_NODE: nodeId },
        timeout: 20_000,
      });
    await Promise.all([runChild("p1-n"), runChild("p2-n")]);
    const doc = readCanvas(vault, created.id);
    expect(doc.nodes.map((item) => item.id).sort()).toEqual(["p1-n", "p2-n"]);
    expect(doc.nodes.find((item) => item.id === "p1-n")).toMatchObject({ x: 19, y: 19 });
    expect(doc.nodes.find((item) => item.id === "p2-n")).toMatchObject({ x: 19, y: 19 });
    expect(readFileSync(join(vault, "wiki", "canvases", `${created.id}.canvas`), "utf8")).toContain('"nodes"');
  }, 25_000);
});

describe("canvas-store 列表带出正在学的一节", () => {
  it("returns learning from the stored lessons and omits it when none", () => {
    const created = createCanvas(vault, { title: "科目", subject: "orbits", today: TODAY, now: NOW }, home);
    const entry = {
      course: "orbits",
      lesson: "D9",
      topic: "轨道",
      sections: [{ material: "m1", section: "s2", label: "§5.2" }],
      missing: [],
      at: NOW,
    };
    patchCanvas(
      vault,
      created.id,
      { lessons: { "orbits/D9": entry }, learning: "orbits/D9" },
      "2026-12-22T10:00:00.000Z",
    );
    expect(listCanvases(vault).find((item) => item.id === created.id)?.learning).toEqual({
      course: "orbits",
      lesson: "D9",
      topic: "轨道",
    });
    const plain = createCanvas(vault, { title: "普通", subject: null, today: TODAY, now: NOW }, home);
    const listed = listCanvases(vault).find((item) => item.id === plain.id);
    expect(listed).toBeDefined();
    expect(listed).not.toHaveProperty("learning");
  });
});
