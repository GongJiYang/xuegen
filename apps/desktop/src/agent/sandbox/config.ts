/**
 * Per-role sandbox policy (stage 4a-1): the `SandboxRuntimeConfig` a wrapped
 * bash command runs under.
 *
 * The write lists mirror the guard's `writeAllowed` so a bash command gets at
 * most what write/edit would allow, minus the locations the dedicated tools
 * own (course pages and board, 周期, 日历) — those stay read-only for every
 * role because bash must not produce them at all. The 领域 session (`domain`)
 * is read-only outright: its `allowWrite` is only the workspace and the temp
 * directories, nothing inside the vault.
 *
 * Pure: `roots` and every rule path arrive canonical via `canon` (the same
 * canonicalization the guard applies), and every entry is marked `literal` so
 * a real directory name containing glob characters (`[`, `?`, `*`) can never
 * be read as a pattern.
 */

import type { FilesystemPathEntry, SandboxRuntimeConfig } from "@anthropic-ai/sandbox-runtime";
import type { SessionRole } from "../../shared/protocol.js";
import { ANKI_ENDPOINT } from "../../shared/anki-url.js";
import { within } from "../guard/path.js";
import {
  deniedReadPaths,
  rulePaths,
  type CanonFn,
  type Roots,
  type RulePaths,
} from "../guard/vault-paths.js";

/** A canonical path entry: a name on disk, never a glob pattern. */
function lit(path: string): FilesystemPathEntry {
  return { path, literal: true };
}

/**
 * Vault locations every role may write — the "any session" group of
 * `writeAllowed` in `../guard/roles.ts` (书房, 卡片, 来源登记,
 * 分析, 实体页, plus the append-only registers `log.md` and `index.md`,
 * 以及书和论文原文 `raw/books`、`raw/papers`——只 bash；guard 的
 * write/edit 仍拒，用户 12-04 批).
 * 与 roles.ts writeAllowed 对应，改一处要改两处；rawIntake 例外：只给 bash。
 */
const ANY_SESSION_WRITE: readonly (keyof RulePaths)[] = [
  "shelf",
  "flashcards",
  "sources",
  "synthesis",
  "entities",
  "articles",
  "log",
  "index",
  "rawIntake",
];

/**
 * The role-keyed extras of `writeAllowed`. `cycles` appears in `DENY_WRITE`
 * too, so on `control` it is a dead entry — kept anyway so this table stays a
 * mechanical mirror of the guard. `coursesBoard` is gone for good: 整理批 1
 * 起总控也不能直接写课程页/看板（只经 course_plan 事务）。
 * 与 roles.ts writeAllowed 对应，改一处要改两处。
 */
const ROLE_WRITE: Record<SessionRole["kind"], readonly (keyof RulePaths)[]> = {
  control: ["cycles", "planDrafts", "subjects", "subjectBoard", "profile"],
  course: ["subjects"],
  domain: [],
  free: ["knowledge"],
  book: ["knowledge"],
};

/**
 * No wrapped command may write these, whatever the role allows: the vault's
 * version directories, the vault's own rules (`wiki/prompts`,
 * root `AGENTS.md`), and everything only the dedicated tools may produce —
 * course pages plus the generated board (`wiki/_generated/courses.md`), 周期, 日历
 * (`raw/` 不在这里：它本来就不在任何 allowWrite 里，只有 `raw/books`、
 * `raw/papers` 经 ANY_SESSION_WRITE 放给 bash). denyWrite
 * carves out of allowWrite, and the seatbelt layer also pins every entry and
 * its ancestors against rename/move (issue #8).
 */
const DENY_WRITE: readonly (keyof RulePaths)[] = [
  "version",
  "vaultRules",
  "courses",
  "coursesBoard",
  "cycles",
  "calendar",
  "canvases",
];

/**
 * 库优先（与 `guard/vault-paths.ts` 的 `isOutsideVaultScratch` 同一条规则）：
 * 一条写清单项若把整个库都包在里面，就不能收。
 *
 * 项目里最常碰到的情形是库整个放在临时目录下（测试库、备份、用户把库放在 `~/tmp`），
 * 而 `rules.tmp` 里有 `os.tmpdir()`：那一条会同时放开库里的每一处，`writeAllowed`
 * 判过的角色清单就全部失效（真沙盒回归里课程会话就此写进了概念页）。工作区落在库的
 * 祖先时同理。库内、库外的草稿位置不受影响——它们都不包含库本身。
 *
 * 结果是沙盒比 guard **更窄**（库在临时目录下时，库外的临时草稿也写不了），这是安全
 * 的方向：清单粒度只有「整个目录」，而 guard 的「库外草稿」没法在 seatbelt 里表达成
 * 减法。
 */
function withoutVault(root: string, vault: string): boolean {
  return !within(vault, root);
}

/**
 * The sandbox configuration for one role.
 *
 * `denyRead` is exactly `deniedReadPaths`: the sandbox matches by path, so
 * the guard's credential *naming* rule under `<home>` cannot be expressed
 * here and stays in the guard — a `<home>` file whose name merely contains
 * `auth`/`token`/`secret`/`key` without being on the exact list is still
 * readable by bash (known gap, reported for the review batch).
 *
 * `allowLocalBinding` is deliberately unset: it would open every local port,
 * while AnkiConnect on `127.0.0.1:8765` is already reachable as an allowed
 * domain literal through the proxy (see the batch self-test). The two arXiv
 * domains are for 书房「加论文」downloading PDFs (approved by the user on
 * 12-04); no other external network access is allowed.
 */
export function sandboxConfigFor(
  role: SessionRole,
  roots: Roots,
  canon: CanonFn,
  options?: { readOnly?: boolean; ankiEndpoint?: string },
): SandboxRuntimeConfig {
  const rules = rulePaths(roots, canon);
  const pick = (keys: readonly (keyof RulePaths)[]): string[] => keys.flatMap((key) => rules[key]);
  // 领域会话只读：连 ANY_SESSION_WRITE 也不放，bash 只能写工作区与临时目录
  // （guard 已在 decide 里拦下 write/edit，这里守住 bash 这一侧）。
  const writeRoots = (
    role.kind === "domain" || options?.readOnly === true
      ? [roots.workspace, ...rules.tmp]
      : [roots.workspace, ...rules.tmp, ...pick(ANY_SESSION_WRITE), ...pick(ROLE_WRITE[role.kind])]
  ).filter((root) => withoutVault(root, roots.vault));
  const ankiHost = new URL(options?.ankiEndpoint ?? ANKI_ENDPOINT).host;
  return {
    network: {
      allowedDomains: [ankiHost, "arxiv.org", "export.arxiv.org"],
      deniedDomains: [],
    },
    filesystem: {
      denyRead: deniedReadPaths(roots, canon).map(lit),
      allowWrite: writeRoots.map(lit),
      denyWrite: [roots.repo, roots.home, ...pick(DENY_WRITE)].map(lit),
    },
  };
}
