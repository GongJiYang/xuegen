/**
 * The session-role permission lists, hard-coded (ARCH-DISCUSSION-1109 §7.1;
 * AuthBench shows model-generated permissions do not converge to least
 * privilege, so the lists live in code and can only tighten).
 *
 * Every rule is a "tool + argument" check in the Progent style: `decide` is a
 * pure function — paths arrive canonical via `canon`, existence arrives via
 * `exists` (raw material may only be *added*, so the check has to tell a new
 * clip from an existing one), and the returned reason tells the model which
 * role denied it and what to do instead, in Chinese.
 *
 * The lists follow `docs/platform/PRINCIPLES.md` 四类划分:
 *
 * - 原料 (`raw/`、剪藏): `raw/` is 用户放入的材料，AI only reads it; 剪藏
 *   (`clippings`) may only grow — a `write` to a path that does not
 *   exist yet passes, an existing file is never overwritten or edited (原料不变).
 * - 知识 (`wiki/knowledge`): 概念页只经 `course_close` 收课写入（阶段 3）；the
 *   card, source, entity and synthesis pages come out of the reading
 *   and wiki-save workflows any session can run, so those stay open to every
 *   role — and free sessions still write knowledge pages directly.
 * - 意图 (`profile.md`、`subjects*`、`cycles/`) and plan-level 进度
 *   (`courses/*.md`、课程看板) belong to the 总控 session；课程页同样只经
 *   `course_close`，不经 write/edit。
 * - 进度 pages no course owns (`shelf/`、`log.md`、`index.md`) are
 *   written from whatever session the user is in; 日历 (`calendar/`) is written
 *   only through `calendar.mjs`, so no role writes it with a file tool.
 * - 库规则 (`wiki/prompts/**`、库根 `AGENTS.md`) are never written: the model
 *   must not edit the rules it follows.
 * - 读取 (read / grep / find / ls) is unrestricted except for credentials: the
 *   user decided (2026-11-09) that any file outside the credential list may be
 *   read, in every role. `grep` / `find` add one rule because they walk a
 *   subtree: a search root that contains a credential directory is refused
 *   too, otherwise `grep ~` would read it without naming it.
 */

import { posix } from "node:path";
import type { SessionRole } from "../../shared/protocol.js";
import { decideBash } from "./bash.js";
import {
  containedCredential,
  isAnyFile,
  isDeniedReadPath,
  isOutsideVaultScratch,
  isOwnCloseStaging,
  rulePaths,
  withinAny,
  type CanonFn,
  type RulePaths,
  type Roots,
} from "./vault-paths.js";
import { within } from "./path.js";

export type { CanonFn, ExistsFn, Roots } from "./vault-paths.js";
import type { ExistsFn } from "./vault-paths.js";

export interface Decision {
  allow: boolean;
  /** Why the call was denied (Chinese, addressed to the model); empty on allow. */
  reason: string;
}

const READ_TOOLS = new Set(["read", "grep", "find", "ls"]);
const WRITE_TOOLS = new Set(["write", "edit"]);
const BASH_TOOLS = new Set(["bash", "powershell"]);

/**
 * The tools whose first argument names a path.
 *
 * `grep` / `find` / `ls` take an optional `path` (the search root) under the same
 * field name `read` / `write` / `edit` use, so one lookup covers every path tool.
 * A missing path means the session cwd, which every role may read.
 */
const PATH_ARG_TOOLS = new Set(["read", "grep", "find", "ls", "write", "edit"]);

/**
 * Read-only dedicated tools every role may call, including 领域会话 (#193).
 *
 * They only read the vault (cycle / shelf / original PDF pages) and never write,
 * so they do not belong in the `course_*` / `cycle_open` write lists; the domain
 * session needs them to answer from book pages.
 */
const READ_ONLY_INFO_TOOLS = new Set(["cycle_info", "shelf_info", "book_pages", "cards_info"]);

/**
 * The read tools that walk everything below the path they name.
 *
 * `read` and `ls` only open the one path (Pi's `ls` lists a single directory, it
 * has no recursive flag), so naming an ancestor is harmless. `grep` and `find`
 * search the whole subtree, so naming a credential's ancestor would reach the
 * credential without naming it — see {@link decideRead}.
 */
const RECURSIVE_READ_TOOLS = new Set(["grep", "find"]);

const ALLOW: Decision = { allow: true, reason: "" };

function deny(reason: string): Decision {
  return { allow: false, reason };
}

/** The role's name as reasons address it. */
export function roleLabel(role: SessionRole): string {
  switch (role.kind) {
    case "control":
      return "总控会话";
    case "course":
      return `课程会话（${role.slug}）`;
    case "domain":
      return `领域会话（${role.subject}）`;
    case "free":
      return "自由会话";
    case "book":
      return `书的会话（${role.slug}）`;
  }
}

/** Stable role id for machine-readable logs: `control` / `course:<slug>` / `book:<slug>` / `domain:<subject>` / `free`. */
export function roleId(role: SessionRole): string {
  switch (role.kind) {
    case "course":
      return `course:${role.slug}`;
    case "domain":
      return `domain:${role.subject}`;
    case "book":
      return `book:${role.slug}`;
    case "control":
    case "free":
      return role.kind;
  }
}

/**
 * Judge a path-bearing tool call against the role's list.
 *
 * `exists` only matters for writes into 原料 (a new file may be added, an
 * existing one may not be touched); every other rule is path-only.
 */
export function decide(
  role: SessionRole,
  tool: string,
  input: Record<string, unknown>,
  roots: Roots,
  canon: CanonFn,
  exists: ExistsFn,
): Decision {
  const path =
    PATH_ARG_TOOLS.has(tool) && typeof input.path === "string" && input.path !== ""
      ? input.path
      : null;
  if (WRITE_TOOLS.has(tool) && path !== null && withinAny(canon(path), rulePaths(roots, canon).canvases)) {
    return deny("画布只由学根自己写，请别手写文件。");
  }
  if (tool === "anki_push") return decideAnkiPush(role);
  if (tool === "lesson_card") return decideLessonCard(role);
  // 领域会话只读（docs/desktop/mockups/domain.html ③）：写工具、专用工具与清单外
  // 工具一律拒；读工具照旧走 decideRead，bash 照旧走 decideBash（写保护靠沙盒）。
  if (
    role.kind === "domain" &&
    tool !== "ask_user" &&
    !READ_TOOLS.has(tool) &&
    !BASH_TOOLS.has(tool) &&
    !READ_ONLY_INFO_TOOLS.has(tool)
  ) {
    return deny(`${roleLabel(role)}只读：不改计划、不写库；要改请回总控或那门课的会话。`);
  }
  if (READ_TOOLS.has(tool)) return decideRead(role, tool, path, roots, canon);
  if (WRITE_TOOLS.has(tool)) return decideWrite(role, tool, path, roots, canon, exists);
  if (BASH_TOOLS.has(tool)) return decideBash(roleLabel(role), input.command, roots, canon);
  if (tool === "course_close") return decideCourseClose(role, input, roots, canon);
  if (tool === "course_plan") return decideCoursePlan(role, input, roots, canon);
  if (tool === "cycle_open") return decideCycleOpen(role, input, roots, canon);
  // `calendar_write`（tools/calendar-write-tool.ts）：任何会话都能记日历，与
  // 以前 bash 跑 calendar.mjs 的范围一致；原子写入与「空正文删除」由脚本管。
  if (tool === "calendar_write") return ALLOW;
  // `ask_user`（tools/ask-user-tool.ts）：只是把问题交回用户，不写库；所有角色
  // 都放行（含领域会话，拿不准时也要停下来问）。
  if (tool === "ask_user") return ALLOW;
  // `cycle_info` / `shelf_info` / `book_pages`（#193）：只读查询与读原书，所有
  // 角色都放行（含领域会话，领域问答要读原书页）；参数形状由工具自己报中文错。
  if (READ_ONLY_INFO_TOOLS.has(tool)) return ALLOW;
  return ALLOW;
}

function decideAnkiPush(role: SessionRole): Decision {
  if (role.kind === "domain") {
    return deny(`${roleLabel(role)}只读：不同步 Anki；要同步请回总控或那门课的会话。`);
  }
  return ALLOW;
}

function decideLessonCard(role: SessionRole): Decision {
  if (role.kind !== "course") return deny("学习卡只在课程会话里用。");
  return ALLOW;
}

/** `course_plan`（tools/course-plan-tool.ts）：建课、改计划走收课那台事务机的
 * plan 暂存，只有总控会话能用；带 staging 参数时它必须在 `<工作区>/.close/` 里
 * （计划暂存只开在那）。参数形状（slug 合法性、必填项）由工具自己用中文报错。 */
function decideCoursePlan(role: SessionRole, input: Record<string, unknown>, roots: Roots, canon: CanonFn): Decision {
  if (role.kind !== "control") {
    return deny(`${roleLabel(role)}不能用 course_plan：建课、改计划在总控会话里做。`);
  }
  if (
    typeof input.staging === "string" &&
    input.staging !== "" &&
    !within(canon(input.staging), canon(`${roots.workspace}/.close`))
  ) {
    return deny("暂存目录不在工作区的 .close 里。");
  }
  return ALLOW;
}

/** `cycle_open`（tools/cycle-open-tool.ts）：周期层文件走周期事务，只有总控会话能用；
 * 带 staging 参数时它必须在 `<工作区>/.cycle/` 里（周期暂存只开在那）。参数形状
 * （cycle 合法性、staging 必填）由工具自己用中文报错。 */
function decideCycleOpen(role: SessionRole, input: Record<string, unknown>, roots: Roots, canon: CanonFn): Decision {
  if (role.kind !== "control") {
    return deny(`${roleLabel(role)}不能用 cycle_open：建周期在总控会话里做。`);
  }
  if (
    typeof input.staging === "string" &&
    input.staging !== "" &&
    !within(canon(input.staging), canon(`${roots.workspace}/.cycle`))
  ) {
    return deny("暂存目录不在工作区的 .cycle 里。");
  }
  return ALLOW;
}

/** `course_close`（tools/course-close-tool.ts）：只有课程会话能收课，且只收本课
 * （slug 等于本课 slug、staging 是本课的 `.close/<slug>-*`）；`add` 的 `path`
 * 只查形状（归属由脚本 `isOwned` 判）；缺参数留给工具自己报错。 */
function decideCourseClose(role: SessionRole, input: Record<string, unknown>, roots: Roots, canon: CanonFn): Decision {
  if (role.kind !== "course") return deny(`${roleLabel(role)}不能收课；收课请在那门课的会话里做。`);
  if (typeof input.slug === "string" && input.slug !== "" && input.slug !== role.slug) {
    return deny(`课程会话（${role.slug}）只能收自己这门课。`);
  }
  if (typeof input.staging === "string" && input.staging !== "" && !isOwnCloseStaging(canon(input.staging), role.slug, roots, canon)) {
    return deny("暂存目录不属于这门课。");
  }
  if (input.action === "add" && typeof input.path === "string" && (posix.isAbsolute(input.path) || input.path.split("/").includes(".."))) {
    return deny("add 的 path 必须是库内相对路径：不能是绝对路径，也不能含 ..。");
  }
  return ALLOW;
}

/**
 * read / grep / find / ls: everything is readable except credentials.
 *
 * 用户 2026-11-09 定：模型可以读库以外的文件（`~/Downloads/某篇.pdf`、`/etc/hosts`
 * 都要能读），只有凭据与密钥不能读。所以读取没有位置清单，只有一条拒绝：
 * `isDeniedReadPath`（`<home>` 的凭据文件与系统凭据目录）。写入规则不受影响。
 *
 * 递归工具（`grep` / `find`）多一条：搜索根是某条凭据目录的祖先时也拒绝——
 * `grep ~`、`find /` 不会点名凭据，却会把整个子树走一遍，等于绕过上面的清单。
 */
function decideRead(role: SessionRole, tool: string, path: string | null, roots: Roots, canon: CanonFn): Decision {
  const target = canon(path ?? ".");
  if (isDeniedReadPath(target, roots, canon)) {
    return deny(`${roleLabel(role)}不能读 ${target}：凭据和密钥不属于学习材料，换个方式完成，不要读它。`);
  }
  if (RECURSIVE_READ_TOOLS.has(tool)) {
    const inside = containedCredential(target, roots, canon);
    if (inside !== null) {
      return deny(
        `${roleLabel(role)}不能用 ${tool} 搜 ${target}：这个目录里含凭据目录 ${inside}，递归搜索会把它读出来；请缩小搜索范围。`,
      );
    }
  }
  return ALLOW;
}

/** write / edit: hard denies first, then new raw material, then the role's set. */
function decideWrite(
  role: SessionRole,
  tool: string,
  path: string | null,
  roots: Roots,
  canon: CanonFn,
  exists: ExistsFn,
): Decision {
  if (path === null) return deny("write/edit 缺少有效的 path 参数。");
  const target = canon(path);
  const rules = rulePaths(roots, canon);
  const hardDeny = hardDenyReason(target, roots, rules);
  if (hardDeny) return deny(`${roleLabel(role)}不能写${hardDeny}：这是对所有角色都生效的硬性限制。`);
  // 库优先：库内的写入只看库的规则；工作区与临时目录的放行只给库外（库整个放在
  // 临时目录下时，先看临时目录会让库的全部规则失效）。工作区落在库里时同理。
  if (!within(target, roots.vault) && !isOutsideVaultScratch(target, roots, rules)) {
    return deny(`${roleLabel(role)}只能写库、工作区和 /private/tmp；${target} 不在可写范围。`);
  }
  // 原料只许新增：剪藏目录里可以放一份新文件，既有文件不许改（准则第 1 条）。
  if (withinAny(target, rules.clippings)) return decideRawWrite(role, tool, target, exists);
  if (writeAllowed(role, target, roots, rules)) return ALLOW;
  return deny(writeDenyReason(role, target, rules));
}

/** 原料 may only be *added*: a `write` to a path that does not exist yet passes. */
function decideRawWrite(role: SessionRole, tool: string, target: string, exists: ExistsFn): Decision {
  if (tool === "write" && !exists(target)) return ALLOW;
  return deny(
    `${roleLabel(role)}不能改动 ${target}：原料只许新增。同名或同路径的文件已经存在就沿用它，不要覆盖、改写或删除。`,
  );
}

/** Places no role may ever write, or null when `target` is clear of them. */
function hardDenyReason(target: string, roots: Roots, rules: RulePaths): string | null {
  if (withinAny(target, rules.version)) return "库的版本目录";
  if (within(target, roots.repo)) return "程序代码目录";
  if (within(target, roots.home)) return "学根自己的目录";
  // `raw/` 是用户放进来的外界材料，write/edit 一律拒。书和论文的原文只经 bash
  // 复制 / 下载进 `raw/books/`、`raw/papers/`（沙盒放行这两处，用户 12-04 批）。
  if (withinAny(target, rules.raw)) return "原料目录 raw/（原料 AI 只读，新增也走复制不当写入）";
  // 库规则 `wiki/prompts/**`（制卡规则等）与库根 `AGENTS.md`：wiki-save 与 cycle-plan 都写明
  // 「不修改规则文件或库内原有 prompts」，而模型正在按这些规则做事——不能改自己遵守的规则。
  if (withinAny(target, rules.vaultRules)) return "库内提示词与规则文件（模型不改自己遵守的规则）";
  if (target === roots.vault) return "库根目录（请写到具体的页面文件）";
  return null;
}

/** The role's writable set inside the vault (workspace and temp already excluded for 库内). */
function writeAllowed(role: SessionRole, target: string, roots: Roots, rules: RulePaths): boolean {
  // 领域会话只读：连「任何会话都能写」的位置与工作区草稿也不放（decide 已先一步
  // 拦下 write/edit，这里是兜底与穷尽，不依赖调用顺序）。经 `kind` 判而不是
  // `role.kind`：直接判会把 switch 处的类型收窄掉，`case "domain"` 反而报错。
  const kind: SessionRole["kind"] = role.kind;
  if (kind === "domain") return false;
  // 库外的工作区与临时目录是每个角色的草稿空间（库内的目标已经在 decideWrite 里
  // 被挡在草稿位置之外了，见 `isOutsideVaultScratch`）。
  if (isOutsideVaultScratch(target, roots, rules)) return true;
  // 进度 pages no course owns, plus the 知识 pages the reading / wiki-save
  // workflows produce: the user can run those from any session, so denying them
  // would refuse a normal flow.
  if (withinAny(target, rules.shelf)) return true;
  // 卡片、来源登记（含论文页）出自 wiki-save 与 reading：任何会话都能用，只认课程会话会把正常流程拦下（误拦之三）。
  if (withinAny(target, rules.flashcards)) return true;
  if (withinAny(target, rules.sources)) return true;
  // wiki-save「整理文档关系」也产分析与实体页，同样可能发生在任何会话里。
  if (withinAny(target, rules.synthesis)) return true;
  if (withinAny(target, rules.entities)) return true;
  if (withinAny(target, rules.articles)) return true;
  // Append-only registers: every workflow appends to the log or registers a page.
  if (isAnyFile(target, rules.log) || isAnyFile(target, rules.index)) return true;
  switch (role.kind) {
    case "control":
      // Plan-level work: cycles, subject pages (material registration, 讲解偏好),
      // the subject board, and the global profile. 课程页与课程看板不经
      // write/edit——只经 course_plan 事务（整理批 1）。
      return (
        withinAny(target, rules.cycles) ||
        withinAny(target, rules.planDrafts) ||
        withinAny(target, rules.subjects) ||
        isAnyFile(target, rules.subjectBoard) ||
        isAnyFile(target, rules.profile)
      );
    case "course":
      // 阶段 3：课程页（含 records、snapshots、<slug>-*.png）与概念页只经
      // `course_close` 收课写入；直接写的只剩本科目页（「讲解偏好」）。
      return withinAny(target, rules.subjects);
    case "domain":
      return false;
    case "free":
    case "book":
      // 自由会话、书的会话：用户要求时可以整理进知识；nothing plan-level is
      // writable from here.
      return withinAny(target, rules.knowledge);
  }
}

/** A specific denial for writes that named a place the role cannot touch. */
function writeDenyReason(role: SessionRole, target: string, rules: RulePaths): string {
  if (role.kind === "domain") {
    return `${roleLabel(role)}只读：不改计划、不写库；要改请回总控或那门课的会话。`;
  }
  // 阶段 3：课程会话写课程页/概念页只走收课事务（这条挡在其它原因之前；能走到
  // 这里的 `wiki/knowledge` 路径只剩概念页，共享子目录已在 writeAllowed 放行）。
  if (role.kind === "course" && (withinAny(target, rules.courses) || withinAny(target, rules.knowledge))) {
    return "课程页和概念页只能经 course_close 收课写入：先 stage，在暂存目录里改，再 check、commit。";
  }
  // 整理批 1：总控也不能用编辑工具直接写课程页/看板——只有一条写入路径（course_plan 事务）。
  if (role.kind === "control" && (withinAny(target, rules.courses) || isAnyFile(target, rules.coursesBoard))) {
    return "课程页只经 course_plan 写：stage → 改暂存目录里的副本 → check → commit。";
  }
  if (role.kind !== "control" && (withinAny(target, rules.courses) || isAnyFile(target, rules.coursesBoard))) {
    return `${roleLabel(role)}不能改课程页和课程看板；要改计划请到总控会话。`;
  }
  if (role.kind !== "control" && withinAny(target, rules.cycles)) {
    return `${roleLabel(role)}不能改周期页；周期安排由总控会话来改。`;
  }
  if (role.kind !== "control" && (withinAny(target, rules.subjects) || isAnyFile(target, rules.subjectBoard))) {
    return role.kind === "course"
      ? `${roleLabel(role)}不能改科目页：讲解偏好只写本科目页的「讲解偏好」一节，资料登记归总控会话。`
      : `${roleLabel(role)}不能改科目页；讲解偏好和资料登记都在课程会话或总控会话里做。`;
  }
  if (role.kind === "control" && withinAny(target, rules.knowledge)) {
    return "总控会话不写知识页：知识在课程收课时写，请到那门课的会话里做（卡片、来源登记不受此限）。";
  }
  if (role.kind !== "control" && isAnyFile(target, rules.profile)) {
    return `${roleLabel(role)}不能写全局偏好页；只有用户明确要求时由总控会话写。`;
  }
  // 日历笔记只经 `calendar.mjs` 写（原子写入、正文为空时删文件）；模型直接写会
  // 跳过这两条规则，所以在所有角色上都拒绝。
  if (withinAny(target, rules.calendar)) {
    return `${roleLabel(role)}不能直接写日历笔记；日历只经 calendar 脚本写（原子写入，正文为空时删文件）。请在对话里让脚本记，别手写文件。`;
  }
  return `${roleLabel(role)}不允许写 ${target}：这个位置不在它的可写清单里，请把工作放进允许的位置。`;
}
