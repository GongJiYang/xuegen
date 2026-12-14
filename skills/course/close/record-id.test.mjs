#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nextRecordId } from "./record-id.mjs";

async function makeStaging(records = {}) {
  const root = await mkdtemp(join(tmpdir(), "record-id-"));
  const staging = join(root, ".close", "epp-20261214-090000");
  await mkdir(join(staging, "wiki", "courses", "epp", "records"), { recursive: true });
  for (const [name, body] of Object.entries(records)) {
    await writeFile(join(staging, "wiki", "courses", "epp", "records", name), body);
  }
  return { root, staging };
}

test("nextRecordId：课程页里当天没有记录 → -01", async () => {
  const fixture = await makeStaging();
  try {
    const text = "## Learning Record\n\n### 2026-11-09-01\n\n- 记一笔。\n";
    assert.equal(nextRecordId(fixture.staging, "epp", "2026-11-10", text), "2026-11-10-01");
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("nextRecordId：课程页与暂存 records 一起取最大值 + 1", async () => {
  const fixture = await makeStaging({ "2026-11.md": "### 2026-11-10-02\n\n- 归档的一笔。\n" });
  try {
    const text = "## Learning Record\n\n### 2026-11-10-01\n\n- 记一笔。\n";
    assert.equal(nextRecordId(fixture.staging, "epp", "2026-11-10", text), "2026-11-10-03");
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("nextRecordId：别天、别月与不是记录标题的行都不算", async () => {
  const fixture = await makeStaging({ "2026-10.md": "### 2026-10-10-09\n\n- 上个月。\n" });
  try {
    const text = "## Learning Record\n\n### 2026-11-09-07\n\n- 昨天。\n- 2026-11-10-05 不是标题。\n";
    assert.equal(nextRecordId(fixture.staging, "epp", "2026-11-10", text), "2026-11-10-01");
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});
