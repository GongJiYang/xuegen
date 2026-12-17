#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCycleWindow } from "./cycle-window.mjs";

const PAGE = `---
cycle: C7
start: 2026-11-06
end: 2026-12-24
---

# C7 · 量词与范式

## Weekly Template

| 星期 | 类型 | 课程 |
|---|---|---|
| 周一 | 深度 | [[subjects/x\\|离散]] |
`;

test("parseCycleWindow：只取 frontmatter 的 cycle / start / end 与一级标题", () => {
  assert.deepEqual(parseCycleWindow(PAGE, "cycles/c7.md"), {
    cycle: "C7",
    start: "2026-11-06",
    end: "2026-12-24",
    title: "量词与范式",
  });
});

test("parseCycleWindow：缺 frontmatter / 缺 cycle / 日期不对 / end 早于 start 都抛错", () => {
  assert.throws(() => parseCycleWindow("# 无 frontmatter\n", "cycles/c7.md"), /缺少 frontmatter/);
  assert.throws(() => parseCycleWindow(PAGE.replace("cycle: C7\n", ""), "cycles/c7.md"), /缺少 cycle/);
  assert.throws(() => parseCycleWindow(PAGE.replace("2026-11-06", "11-06"), "cycles/c7.md"), /start \/ end/);
  assert.throws(() => parseCycleWindow(PAGE.replace("2026-12-24", "2026-10-01"), "cycles/c7.md"), /end 早于 start/);
});
