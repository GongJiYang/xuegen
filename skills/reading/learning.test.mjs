#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readLearning } from "./learning.mjs";

async function makeHome(desktop) {
  const home = await mkdtemp(join(tmpdir(), "reading-learning-"));
  if (desktop !== undefined) {
    const text = typeof desktop === "string" ? desktop : JSON.stringify(desktop);
    await writeFile(join(home, "desktop.json"), text, "utf8");
  }
  return home;
}

test("readLearning：读 desktop.json 的 learning；缺文件、坏 JSON、形状不对都返回 {}", async () => {
  const ok = await makeHome({ learning: { afterRead: true, segmentPages: 35 } });
  assert.deepEqual(readLearning({ XUEGEN_HOME: ok }), { afterRead: true, segmentPages: 35 });

  const empty = await makeHome();
  assert.deepEqual(readLearning({ XUEGEN_HOME: empty }), {});

  const broken = await makeHome("{not json");
  assert.deepEqual(readLearning({ XUEGEN_HOME: broken }), {});

  const noLearning = await makeHome({ other: 1 });
  assert.deepEqual(readLearning({ XUEGEN_HOME: noLearning }), {});

  const wrongShape = await makeHome({ learning: [] });
  assert.deepEqual(readLearning({ XUEGEN_HOME: wrongShape }), {});

  for (const dir of [ok, empty, broken, noLearning, wrongShape]) {
    await rm(dir, { recursive: true, force: true });
  }
});
