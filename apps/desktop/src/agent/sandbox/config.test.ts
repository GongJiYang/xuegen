/**
 * `sandboxConfigFor`（阶段 4a-1）的形状与 guard 一致性。
 *
 * `config.ts` 的写清单是手抄 `guard/roles.ts` 的 `writeAllowed`（注释「改一处
 * 要改两处」）。重构不是这一单的事，这里先用测试把两边钉住：
 *
 * 1. 形状：网络只放 AnkiConnect、不设 `allowLocalBinding`；文件系统条目全是
 *    `{ path, literal: true }` 的绝对路径；`denyRead` 就是 `deniedReadPaths`；
 *    `allowWrite` / `denyWrite` 覆盖各自那一组 `rulePaths` 键。
 * 2. 一致性（核心）：沙盒放行的写，guard 的 `write/edit` 也必须放行——沙盒绝不
 *    比 guard 宽。唯一例外是 `rawIntake`（`raw/books`、`raw/papers`）：书和论文
 *    原文只经 bash 复制 / 下载进来，write/edit 仍拒（用户 12-04 批）。反方向不要求
 *    （guard 放行的课程页、看板、周期、日历由专用工具独占，bash 一律拦），但
 *    「guard 放行而沙盒拦」的样本必须全部落在那几类里，多出别的键就是手抄漏了。
 * 3. 课程会话不能经 bash 写课程页与概念页；自由会话写概念页放行。
 * 4. 库路径里带 glob 字符（`[`、`*`）时，条目仍按字面路径送达沙盒。
 *
 * 不启动真正的 seatbelt：`runner.ts` 不在这一单的范围内（真沙盒回归属于接入后
 * 的 4a-2）。
 */

import { isAbsolute } from "node:path";
import { describe, expect, it } from "vitest";
import type { FilesystemPathEntry } from "@anthropic-ai/sandbox-runtime";
import { within } from "../guard/path.js";
import { decide } from "../guard/roles.js";
import { deniedReadPaths, rulePaths, type CanonFn, type Roots, type RulePaths } from "../guard/vault-paths.js";
import type { SessionRole } from "../../shared/protocol.js";
import { sandboxConfigFor } from "./config.js";

const V = "/vault";
const W = "/home/learning";
const H = "/home/.xuegen";
const R = "/repo";

const roots: Roots = { vault: V, workspace: W, home: H, repo: R, temp: "/private/var/folders/x/T" };

/** Paths are already canonical here: this tests the lists, not `canonical`. */
const canon: CanonFn = (path: string): string => {
  if (path.startsWith("~")) return path.replace("~", "/home/user");
  return path.startsWith("/") ? path : `${V}/${path}`;
};

/** Nothing exists, unless the test says otherwise（原料只许新增，写新文件用 false）. */
const nothing = (): boolean => false;

const controlRole: SessionRole = { kind: "control" };
const courseRole: SessionRole = { kind: "course", slug: "discrete-math-epp" };
const freeRole: SessionRole = { kind: "free" };
const bookRole: SessionRole = { kind: "book", slug: "epp" };

const ROLES: readonly { name: string; role: SessionRole }[] = [
  { name: "control", role: controlRole },
  { name: "course", role: courseRole },
  { name: "free", role: freeRole },
  { name: "book", role: bookRole },
];

/** `RulePaths` 的键；用于遍历「每个键取一个代表路径」。 */
const RULE_KEYS = Object.keys(rulePaths(roots, canon)) as (keyof RulePaths)[];

/** 键里放的是文件而不是目录（`wiki/log.md` 这类单文件规则）。 */
const FILE_KEYS = new Set<keyof RulePaths>(["log", "index", "profile", "subjectBoard", "coursesBoard"]);

/** Parse a filesystem list into its literal entries, asserting the shape on the way. */
function entries(list: readonly FilesystemPathEntry[]): { path: string; literal: true }[] {
  return list.map((entry) => {
    // A bare string would be *pattern* syntax: a directory named `v[1]` or `a*b`
    // must never be read that way.
    expect(typeof entry, `expected a literal entry, got the string ${String(entry)}`).toBe("object");
    if (typeof entry === "string") throw new Error(`not a literal entry: ${entry}`);
    expect(entry.literal, `entry ${entry.path} is not marked literal`).toBe(true);
    expect(isAbsolute(entry.path), `entry ${entry.path} is not absolute`).toBe(true);
    return { path: entry.path, literal: entry.literal };
  });
}

function pathsOf(list: readonly FilesystemPathEntry[]): string[] {
  return entries(list).map((entry) => entry.path);
}

/** 沙盒放行写 `target`：落在某个 allowWrite 项之内，且不在任何 denyWrite 项之内。 */
function sandboxAllowsWrite(config: ReturnType<typeof sandboxConfigFor>, target: string): boolean {
  const allowed = pathsOf(config.filesystem.allowWrite).some((dir) => within(target, dir));
  const denied = pathsOf(config.filesystem.denyWrite).some((dir) => within(target, dir));
  return allowed && !denied;
}

interface Sample {
  /** 这条样本来自哪个 `rulePaths` 键（不是规则路径时为 null）。 */
  key: keyof RulePaths | null;
  path: string;
}

/** `rulePaths` 每个键下每个目录/文件各取一个代表路径，再加上库内不属于任何规则的路径。 */
function samples(rules: RulePaths): Sample[] {
  const list: Sample[] = [];
  for (const key of RULE_KEYS) {
    for (const entry of rules[key]) {
      // 目录取 `<dir>/x.md`，单文件规则取它本身。
      const isFile = FILE_KEYS.has(key) || entry.endsWith(".md");
      list.push({ key, path: isFile ? entry : `${entry}/x.md` });
    }
  }
  list.push({ key: null, path: `${V}/wiki/x.md` }, { key: null, path: `${V}/notes/y.md` });
  return list;
}

/**
 * 允许「guard 放行、沙盒拦」的键：这些位置由专用工具独占（课程页与看板、周期、
 * 日历），bash 一律不写。
 *
 * `clippings`（原料剪藏）是**刻意的窄**：guard 只许新增（`write` 到一个不存在的
 * 路径才放行），沙盒的清单只有「整个目录」一种粒度，放开就会让 bash 覆盖已有原料
 * ——与本单要求的方向（沙盒不比 guard 宽）相反，所以宁可不放。见报告。
 */
const NARROW_BY_DESIGN = new Set<keyof RulePaths>(["courses", "coursesBoard", "cycles", "calendar", "clippings"]);

/**
 * 「沙盒放行、guard 的 write/edit 拦」是刻意的键：书和论文原文只经 bash 复制 /
 * 下载进 `raw/books`、`raw/papers`（write/edit 一律拒，用户 12-04 批）。这些样本
 * 两头都要钉住：沙盒必须放行、write/edit 必须拒。
 */
const BASH_ONLY = new Set<keyof RulePaths>(["rawIntake"]);

const ALLOWED_DOMAINS = ["127.0.0.1:8765", "arxiv.org", "export.arxiv.org"];

describe("sandboxConfigFor — 形状", () => {
  for (const { name, role } of ROLES) {
    it(`${name}：网络只放 127.0.0.1:8765 与 arXiv，不设 allowLocalBinding`, () => {
      const config = sandboxConfigFor(role, roots, canon);
      expect(config.network.allowedDomains).toEqual(ALLOWED_DOMAINS);
      // 11-10 定：不开本地端口绑定，Anki 走代理的放行域名。
      expect(config.network).not.toHaveProperty("allowLocalBinding");
      expect(JSON.stringify(config)).not.toContain("allowLocalBinding");
    });

    it(`${name}：清单全是字面绝对路径，denyRead 就是 deniedReadPaths，写清单覆盖两组键`, () => {
      const config = sandboxConfigFor(role, roots, canon);
      const rules = rulePaths(roots, canon);

      // 三个清单的每一项都是 { path, literal: true } 的绝对路径（`entries` 已断言）。
      const denyRead = pathsOf(config.filesystem.denyRead);
      const allowWrite = pathsOf(config.filesystem.allowWrite);
      const denyWrite = pathsOf(config.filesystem.denyWrite);
      expect(denyRead).toEqual(deniedReadPaths(roots, canon).map(canon));
      expect(new Set(denyRead)).toEqual(new Set(deniedReadPaths(roots, canon)));

      // denyWrite：版本目录（.git/.jj）、库规则（wiki/prompts、库根 AGENTS.md）、
      // 课程页与看板（两种拼写）、周期、日历，外加 repo 与 home。
      expect(denyWrite).toEqual(expect.arrayContaining([R, H]));
      for (const key of ["version", "vaultRules", "courses", "coursesBoard", "cycles", "calendar", "canvases"] as const) {
        expect(denyWrite, `denyWrite 少了 ${key}`).toEqual(expect.arrayContaining(rules[key]));
      }
      // `raw/` 不能进 denyWrite：denyWrite 会从 allowWrite 里挖掉子目录，留着它
      // `raw/books`、`raw/papers` 这两个 bash intake 目录就放不开；`raw/` 其它位置
      // 靠「不在任何 allowWrite 里」拦。
      expect(denyWrite).not.toContain(`${V}/raw`);
      // 名字对齐本单列举的路径，防止 rulePaths 某天悄悄改名。
      expect(denyWrite).toEqual(
        expect.arrayContaining([
          `${V}/.git`,
          `${V}/.jj`,
          `${V}/wiki/prompts`,
          `${V}/AGENTS.md`,
          `${V}/wiki/courses`,
          `${V}/wiki/_generated/courses.md`,
          `${V}/wiki/cycles`,
          `${V}/wiki/calendar`,
          `${V}/wiki/canvases`,
        ]),
      );

      // allowWrite：工作区、每条 tmp，以及任何会话都能写的进度与知识页。
      expect(allowWrite).toEqual(expect.arrayContaining([W, ...rules.tmp]));
      const anySession = [
        "shelf",
        "flashcards",
        "sources",
        "synthesis",
        "entities",
        "articles",
        "log",
        "index",
      ] as const;
      for (const key of anySession) expect(allowWrite, `allowWrite 少了 ${key}`).toEqual(expect.arrayContaining(rules[key]));
    });

    it(`${name}：raw/books、raw/papers 放给 bash（书和论文原文），raw/ 其余位置不放`, () => {
      const config = sandboxConfigFor(role, roots, canon);
      const allowWrite = pathsOf(config.filesystem.allowWrite);
      expect(allowWrite).toContain(`${V}/raw/books`);
      expect(allowWrite).toContain(`${V}/raw/papers`);
      // 只放这两个子目录：`raw/` 本身不挖开，`raw/notes` 这类位置照旧写不了。
      expect(allowWrite).not.toContain(`${V}/raw`);
      expect(sandboxAllowsWrite(config, `${V}/raw/papers/x.pdf`)).toBe(true);
      expect(sandboxAllowsWrite(config, `${V}/raw/x.pdf`)).toBe(false);
      expect(sandboxAllowsWrite(config, `${V}/raw/other/x.pdf`)).toBe(false);
    });

    it(`${name}：wiki/articles 放给每个会话（/总结成文 存文章）`, () => {
      const config = sandboxConfigFor(role, roots, canon);
      const article = `${V}/wiki/articles/2026-12-14-closure.md`;
      expect(sandboxAllowsWrite(config, article)).toBe(true);
      expect(decide(role, "write", { path: article }, roots, canon, nothing).allow).toBe(true);
    });
  }
});

describe("sandboxConfigFor — 与 guard 一致（沙盒不比 guard 宽）", () => {
  for (const { name, role } of ROLES) {
    it(`${name}：沙盒放行的每一处 decide(role, "write") 也放行（rawIntake 例外：只给 bash，write/edit 仍拒）`, () => {
      const config = sandboxConfigFor(role, roots, canon);
      const rules = rulePaths(roots, canon);
      /** guard 放行、沙盒拦下的样本：只允许落在专用工具独占的位置。 */
      const narrower: Sample[] = [];

      for (const sample of samples(rules)) {
        const decision = decide(role, "write", { path: sample.path }, roots, canon, nothing);
        if (sample.key !== null && BASH_ONLY.has(sample.key)) {
          // bash 放、write/edit 拒，两头反着钉。
          expect(sandboxAllowsWrite(config, sample.path), `${name} 沙盒该放行 ${sample.path}`).toBe(true);
          expect(decision.allow, `${name} write/edit 不该放行 ${sample.path}`).toBe(false);
          continue;
        }
        if (sandboxAllowsWrite(config, sample.path)) {
          expect(decision.allow, `${name} 沙盒放行 ${sample.path} 但 guard 拦了：${decision.reason}`).toBe(true);
        } else if (decision.allow) {
          narrower.push(sample);
        }
      }

      // 反方向不要求，但多出来的键就是手抄漏了（或沙盒悄悄放宽了）。
      const unexpected = narrower.filter((sample) => sample.key === null || !NARROW_BY_DESIGN.has(sample.key));
      expect(
        unexpected.map((sample) => `${sample.key ?? "(非规则路径)"}: ${sample.path}`),
        `guard 放行而沙盒拦下的样本里有不属于【专用工具独占】的位置`,
      ).toEqual([]);
    });
  }
});

describe("sandboxConfigFor — 课程会话的写边界", () => {
  it("course 不许经 bash 写课程页与概念页，free 写概念页放行", () => {
    const courseConfig = sandboxConfigFor(courseRole, roots, canon);
    for (const path of [
      `${V}/wiki/courses/discrete-math-epp.md`,
      `${V}/wiki/knowledge/concepts/x.md`,
      // 旧目录名不再被当成知识页：课程会话写它落到普通 wiki 页的通用拒绝。
      `${V}/wiki/知识/concepts/x.md`,
    ]) {
      expect(sandboxAllowsWrite(courseConfig, path), path).toBe(false);
    }

    const freeConfig = sandboxConfigFor(freeRole, roots, canon);
    expect(sandboxAllowsWrite(freeConfig, `${V}/wiki/knowledge/concepts/x.md`)).toBe(true);
    // free 也只能写知识目录：旧目录名不在放行清单里。
    expect(sandboxAllowsWrite(freeConfig, `${V}/wiki/知识/concepts/x.md`)).toBe(false);
  });
});

describe("sandboxConfigFor — 原料剪藏刻意不开（清单粒度做不到「只许新增」）", () => {
  it("clippings 不在 allowWrite 里；guard 只对新文件放行", () => {
    const rules = rulePaths(roots, canon);
    for (const { name, role } of ROLES) {
      const config = sandboxConfigFor(role, roots, canon);
      for (const path of rules.clippings.flatMap((dir) => [`${dir}/新链接.md`, `${dir}/已有剪藏.md`])) {
        expect(sandboxAllowsWrite(config, path), `${name}: ${path}`).toBe(false);
      }
    }
    // guard 的规则是「write 到一个不存在的路径才放行」（原料只许新增）。沙盒清单只有
    // 「整个目录」的粒度，放开 clippings 就等于让 bash 覆盖已有原料——比 guard 宽，
    // 所以宁愿窄在这里：剪藏用 write 工具（不经沙盒）就照常工作。
    const newClip = `${V}/clippings/新链接.md`;
    expect(decide(freeRole, "write", { path: newClip }, roots, canon, nothing).allow).toBe(true);
    expect(decide(freeRole, "write", { path: newClip }, roots, canon, () => true).allow).toBe(false);
  });
});

describe("sandboxConfigFor — XUEGEN_ANKI_URL 指定的假 Anki", () => {
  const ALL_ROLES: readonly { name: string; role: SessionRole }[] = [
    ...ROLES,
    { name: "domain", role: { kind: "domain", subject: "programming-paradigms" } },
  ];

  it("没给地址时清单和默认一样", () => {
    for (const { name, role } of ALL_ROLES) {
      const config = sandboxConfigFor(role, roots, canon);
      expect(config.network.allowedDomains, name).toEqual(ALLOWED_DOMAINS);
    }
  });

  for (const endpoint of ["http://127.0.0.1:19876", "http://localhost:19876"]) {
    const host = new URL(endpoint).host;
    it(`给了 ${endpoint} 时每个角色的清单都有 ${host}、没有 127.0.0.1:8765`, () => {
      for (const { name, role } of ALL_ROLES) {
        const config = sandboxConfigFor(role, roots, canon, { ankiEndpoint: endpoint });
        expect(config.network.allowedDomains, name).toEqual([host, "arxiv.org", "export.arxiv.org"]);
        expect(config.network.allowedDomains, name).not.toContain("127.0.0.1:8765");
      }
    });
  }
});

describe("sandboxConfigFor — 路径里的 glob 字符", () => {
  it("库根是 /v[1]/库* 时条目仍是字面路径，[ 与 * 原样保留", () => {
    const globVault = "/v[1]/库*";
    const globRoots: Roots = { ...roots, vault: globVault };
    const rules = rulePaths(globRoots, canon);
    const config = sandboxConfigFor(controlRole, globRoots, canon);

    // `pathsOf` 已经断言每一项都是 { path, literal: true } 的绝对路径；这里再看
    // 清单里确实是库内路径，且 `[1]` / `*` 原样保留（没有转义、没有展开）。
    const allowWrite = pathsOf(config.filesystem.allowWrite);
    const denyWrite = pathsOf(config.filesystem.denyWrite);
    expect(allowWrite).toContain(`${globVault}/wiki/shelf`);
    expect(allowWrite).toContain(`${globVault}/wiki/knowledge/flashcards`);
    expect(denyWrite).toContain(`${globVault}/wiki/courses`);
    expect(denyWrite).toContain(`${globVault}/wiki/_generated/courses.md`);
    expect(denyWrite).toContain(`${globVault}/.git`);

    const vaultEntries = [...allowWrite, ...denyWrite].filter((path) => path.startsWith(globVault));
    expect(vaultEntries.length).toBeGreaterThan(0);
    for (const path of vaultEntries) {
      // 人工转义（`\\[1\\]`、`\\*`）会把字面路径写成一个不存在的位置。
      expect(path, path).not.toContain("\\");
    }

    // 反方向：清单里的每一条库内路径都真的来自 `rulePaths`（没有被 inlining 或转义弄成别的拼写）。
    const known = new Set(RULE_KEYS.flatMap((key) => rules[key]));
    for (const path of vaultEntries) {
      expect(known.has(path), `${path} 不是任何 rulePaths 项`).toBe(true);
    }
  });
});

describe("sandboxConfigFor — 领域会话只读", () => {
  const domainRole: SessionRole = { kind: "domain", subject: "programming-paradigms" };

  it("domain 的 allowWrite 只有工作区与临时目录，不含库里任何路径", () => {
    const config = sandboxConfigFor(domainRole, roots, canon);
    const allowWrite = pathsOf(config.filesystem.allowWrite);
    expect(allowWrite).toEqual(expect.arrayContaining([W, ...rulePaths(roots, canon).tmp]));
    expect(allowWrite.every((path) => !within(path, V))).toBe(true);
    // 领域会话只读：连 bash intake 目录也不放。
    expect(allowWrite).not.toContain(`${V}/raw/books`);
    expect(allowWrite).not.toContain(`${V}/raw/papers`);

    // 库内每条规则路径的样本在沙盒里都不可写（课程页、概念页、log.md、摘录……
    // 一个不放；临时目录规则在库外，本来就允许）。
    for (const sample of samples(rulePaths(roots, canon)).filter((s) => within(s.path, V))) {
      expect(sandboxAllowsWrite(config, sample.path), sample.path).toBe(false);
    }
    // denyRead（凭据）与 denyWrite（受保护位置）照旧。
    expect(pathsOf(config.filesystem.denyRead)).toEqual(deniedReadPaths(roots, canon));
    expect(pathsOf(config.filesystem.denyWrite)).toEqual(expect.arrayContaining([R, H, `${V}/wiki/courses`]));
  });
});

describe("sandboxConfigFor — 书的会话写清单与自由会话相同", () => {
  it("book 的 allowWrite 与 free 完全一致", () => {
    const book = sandboxConfigFor(bookRole, roots, canon);
    const free = sandboxConfigFor(freeRole, roots, canon);
    expect(new Set(pathsOf(book.filesystem.allowWrite))).toEqual(new Set(pathsOf(free.filesystem.allowWrite)));
    // 概念页可写；课程页、周期、科目页不可写（与 guard 一致）。
    expect(sandboxAllowsWrite(book, `${V}/wiki/knowledge/concepts/x.md`)).toBe(true);
    for (const path of [`${V}/wiki/courses/epp.md`, `${V}/wiki/cycles/c1.md`, `${V}/wiki/subjects/x.md`]) {
      expect(sandboxAllowsWrite(book, path), path).toBe(false);
    }
  });
});

describe("sandboxConfigFor — 读了外来资料的一轮只读（#194 2/2）", () => {
  it("readOnly 的 control 角色写清单与 domain 一样，不含库里任何路径", () => {
    const readOnly = sandboxConfigFor(controlRole, roots, canon, { readOnly: true });
    const domain = sandboxConfigFor({ kind: "domain", subject: "programming-paradigms" }, roots, canon);
    const allowWrite = pathsOf(readOnly.filesystem.allowWrite);

    expect(new Set(allowWrite)).toEqual(new Set(pathsOf(domain.filesystem.allowWrite)));
    expect(allowWrite).toEqual(expect.arrayContaining([W, ...rulePaths(roots, canon).tmp]));
    expect(allowWrite.every((path) => !within(path, V))).toBe(true);
    expect(allowWrite).not.toContain(`${V}/raw/books`);
    expect(allowWrite).not.toContain(`${V}/raw/papers`);
  });
});

describe("sandboxConfigFor — 课草稿目录只给总控（#680）", () => {
  const domainRole: SessionRole = { kind: "domain", subject: "programming-paradigms" };
  const everyRole: readonly { name: string; role: SessionRole }[] = [
    ...ROLES,
    { name: "domain", role: domainRole },
  ];

  it("总控的沙盒能写两个草稿目录", () => {
    const config = sandboxConfigFor(controlRole, roots, canon);
    expect(sandboxAllowsWrite(config, `${V}/wiki/plans/.drafts/x.json`)).toBe(true);
    expect(sandboxAllowsWrite(config, `${V}/wiki/plans/.routes/x.json`)).toBe(true);
    expect(sandboxAllowsWrite(config, `${V}/wiki/plans/x.json`)).toBe(false);
    expect(sandboxAllowsWrite(config, `${V}/wiki/plans/.other/x.json`)).toBe(false);
    expect(sandboxAllowsWrite(config, `${V}/wiki/plans/.drafts-x/x.json`)).toBe(false);
  });

  it("其它角色的沙盒不能写两个草稿目录", () => {
    for (const { name, role } of everyRole.filter((entry) => entry.name !== "control")) {
      const config = sandboxConfigFor(role, roots, canon);
      for (const path of [`${V}/wiki/plans/.drafts/x.json`, `${V}/wiki/plans/.routes/x.json`]) {
        expect(sandboxAllowsWrite(config, path), `${name}: ${path}`).toBe(false);
      }
    }
  });

  it("readOnly 时总控也不能写两个草稿目录", () => {
    const config = sandboxConfigFor(controlRole, roots, canon, { readOnly: true });
    for (const path of [`${V}/wiki/plans/.drafts/x.json`, `${V}/wiki/plans/.routes/x.json`]) {
      expect(sandboxAllowsWrite(config, path)).toBe(false);
    }
  });
});

describe("sandboxConfigFor — 画布只由学根自己写", () => {
  it("所有角色的 denyWrite 都含 wiki/canvases，bash 写不了", () => {
    const rules = rulePaths(roots, canon);
    for (const { name, role } of ROLES) {
      const config = sandboxConfigFor(role, roots, canon);
      expect(pathsOf(config.filesystem.denyWrite), name).toEqual(expect.arrayContaining(rules.canvases));
      for (const dir of rules.canvases) {
        expect(sandboxAllowsWrite(config, `${dir}/2026-12-22-01.canvas`), `${name}: ${dir}`).toBe(false);
      }
    }
  });
});
