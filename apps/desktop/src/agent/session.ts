/**
 * Xuegen session factory.
 *
 * Builds a Pi `AgentSession` whose configuration matches the CLI (`bin/xuegen.mjs`):
 * no automatic discovery of extensions, skills, prompt templates, themes, or
 * context files; only the repository `skills/` directory; `instructions.md`
 * appended to the system prompt; the guard, `course_close`, `course_plan`,
 * `calendar_write`, tool-search and MCP extensions enabled; project trust
 * declined (the CLI's `--no-approve`).
 *
 * On macOS the guard also wraps every allowed `bash` command in the stage-4a
 * seatbelt sandbox (`sandbox/runner.ts`). `XUEGEN_SANDBOX=off` skips creating
 * the runner entirely — the escape hatch while a sandbox problem is being
 * diagnosed; the guard's own checks still apply either way.
 *
 * Pi captures filesystem paths from the environment when its modules load, so
 * this module applies the isolation first and then imports Pi dynamically.
 * The `import type` above is erased at compile time and loads nothing at
 * runtime, so it does not violate that ordering; only value imports must stay
 * dynamic. Never top-level-import a Pi *value* in a module this one depends on;
 * call `createXuegenSession()` instead.
 */

import { applyXuegenEnvironment, repoRoot, stableRoot } from "./environment.js";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isOwnSessionPath } from "./session-file.js";
import { rolePrompt, roleSkillFilter } from "./role-skills.js";
import { enabledSkillDirs, readDisabledSkills } from "./skill-paths.js";
import { withTransientRetry } from "./transient-error.js";
import { createGuardExtension } from "./guard/extension.js";
import { guardRoots, nodePathFacts, readVaultRoot } from "./guard/facts.js";
import { createUntrustedExtension } from "./guard/untrusted.js";
import { createTaint } from "./guard/taint.js";
import { canonicalParts, expandTilde } from "./guard/path.js";
import { inferSessionRole } from "./guard/session-role.js";
import { createSandboxRunner } from "./sandbox/runner.js";
import { createAskUserExtension } from "./tools/ask-user-tool.js";
import { createBookPagesExtension } from "./tools/book-pages-tool.js";
import { createCalendarWriteExtension } from "./tools/calendar-write-tool.js";
import {
  createCourseCloseExtension,
  type CourseCloseFinishOptions,
} from "./tools/course-close-tool.js";
import { createCoursePlanExtension } from "./tools/course-plan-tool.js";
import { createCycleInfoExtension } from "./tools/cycle-info-tool.js";
import { createLessonCardExtension } from "./tools/lesson-card-tool.js";
import { createCycleOpenExtension } from "./tools/cycle-open-tool.js";
import { createShelfInfoExtension } from "./tools/shelf-info-tool.js";
import { createCardsInfoExtension } from "./tools/cards-info-tool.js";
import { createAnkiPushExtension } from "./tools/anki-push-tool.js";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import type { CommandInfo, ModelInfo, SessionRole } from "../shared/protocol.js";
import {
  learningPrompt,
  normalizeLearning,
  type LearningSettings,
} from "../shared/learning-flow/settings.js";

/**
 * The repository `skills/` directory, resolved from the repo root (not copied).
 *
 * For display only (`smoke.ts`). The paths Pi actually loads come from
 * `skillPaths()`, which goes through `stableRoot()` so the system prompt
 * records a path that survives reinstalls.
 */
export const skillsDir = join(repoRoot, "skills");

/**
 * Skill directories the agent loads: every skill under the repository
 * `skills/` and the user's `~/.xuegen/skills/` that is not disabled
 * (`desktop.json` `disabledSkills`). Kept in the order Pi should resolve name
 * clashes (builtin first).
 *
 * The repository path goes through `stableRoot(home)`: Pi writes it into the
 * system prompt, and a transcript keeps replaying whatever path it saw, so it
 * must not move with the installation (see `stableRoot` in `environment.ts`).
 */
export function skillPaths(
  home: string,
  disabled: readonly string[] = [],
  keep?: (name: string) => boolean,
): string[] {
  const personal = join(home, "skills");
  const builtin = join(stableRoot(home), "skills");
  // Hand Pi each skill directory individually (a directory holding SKILL.md is
  // discovered as a skill root); the disabled ones are never handed over.
  return [
    ...enabledSkillDirs(builtin, disabled, keep),
    ...enabledSkillDirs(personal, disabled, keep),
  ];
}

/**
 * Read the repository `instructions.md` that becomes the appended system prompt
 * (`bin/xuegen.mjs --append-system-prompt`), through the stable path for the
 * same reason as the skill directories.
 */
export function readInstructions(home: string): string {
  return readFileSync(join(stableRoot(home), "instructions.md"), "utf8");
}

export function readLearningSettings(home: string): LearningSettings {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(home, "desktop.json"), "utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return normalizeLearning((parsed as Record<string, unknown>).learning);
  } catch {
    return {};
  }
}

function appendPrompts(home: string, role: SessionRole): string[] {
  const prompts = [readInstructions(home), rolePrompt(role, readVaultRoot(home))];
  const learning = role.kind === "domain" ? null : learningPrompt(readLearningSettings(home), role.kind);
  if (learning !== null) prompts.push(learning);
  return prompts;
}

export interface CreateXuegenSessionOptions {
  /**
   * Continue the most recent session for `cwd` (equivalent to `xuegen -c`).
   * Defaults to true, matching the desktop default of resuming on launch.
   */
  continueRecent?: boolean;
  /**
   * Open this earlier session file instead (a course's own session). Ignored
   * unless it is an existing `.jsonl` under `<home>/sessions/`; a missing or
   * foreign path falls back to a new session.
   */
  sessionFile?: string;
  /**
   * The guard role the interface assigned this session. When absent the role
   * is inferred from the session file's own hints (opening marker, remembered
   * maps) and falls back to `free`.
   */
  role?: SessionRole;
  background?: CourseCloseFinishOptions;
}

export interface XuegenSessionBundle {
  session: AgentSession;
  cwd: string;
  home: string;
  /** The role the guard enforces on this session. */
  role: SessionRole;
  /** Warning when a restored session ran on a different model than saved. */
  modelFallbackMessage?: string;
}

/**
 * Create a Pi agent session configured exactly like the CLI's Xuegen session.
 *
 * The returned session has extensions bound, so the MCP extension connects its
 * servers. Callers own the session and must `dispose()` it.
 */
export async function createXuegenSession(
  options: CreateXuegenSessionOptions = {},
): Promise<XuegenSessionBundle> {
  const { home, cwd } = applyXuegenEnvironment();

  const {
    createAgentSession,
    createMcpExtension,
    createToolSearchExtension,
    DefaultResourceLoader,
    SessionManager,
    SettingsManager,
  } = await import("@earendil-works/pi-coding-agent");

  // The session manager is created first so a restored session's file is known
  // before the resource loader decides which skills to load: `sessionFile` /
  // `continueRecent` carry no explicit role, so the opening marker is read from
  // that file's head. A brand-new session has no file yet and is `free`.
  const sessionManager = options.background
    ? SessionManager.inMemory(cwd)
    : options.sessionFile
      ? isOwnSessionPath(home, options.sessionFile)
        ? SessionManager.open(options.sessionFile)
        : SessionManager.create(cwd)
      : options.continueRecent === false
        ? SessionManager.create(cwd)
        : SessionManager.continueRecent(cwd);

  // The guard reads its role lazily, so assigning it now is enough.
  const role: { current: SessionRole } = {
    current: options.background
      ? { kind: "course", slug: options.background.slug }
      : (options.role ?? inferSessionRole(home, sessionManager.getSessionFile() ?? null)),
  };
  const facts = nodePathFacts();
  let sessionId = "";
  const roots = guardRoots(home, cwd, facts);
  // The sandbox gets the same canonicalization the guard checks with, so the
  // lists it enforces name exactly the paths the guard judged.
  const canon = (path: string): string =>
    canonicalParts(expandTilde(path, homedir()), cwd, facts).canonical;
  const sandbox =
    process.platform === "darwin" && process.env.XUEGEN_SANDBOX !== "off"
      ? await createSandboxRunner(roots, canon)
      : undefined;
  const taint = createTaint();
  const guard = createGuardExtension({
    role: () => role.current,
    sessionId: () => sessionId,
    roots,
    home,
    cwd,
    facts,
    taint,
    ...(sandbox !== undefined ? { sandbox } : {}),
  });

  const extensionFactories = options.background
    ? [
        { name: "guard", factory: guard },
        { name: "untrusted", factory: createUntrustedExtension(taint) },
        {
          name: "course-close",
          factory: createCourseCloseExtension({
            repo: repoRoot,
            home,
            cwd,
            finish: options.background,
          }),
        },
        { name: "book-pages", factory: createBookPagesExtension({ home }) },
      ]
    : [
        { name: "guard", factory: guard },
        { name: "untrusted", factory: createUntrustedExtension(taint) },
        { name: "course-close", factory: createCourseCloseExtension({ repo: repoRoot, home, cwd }) },
        { name: "course-plan", factory: createCoursePlanExtension({ repo: repoRoot, home, cwd }) },
        { name: "cycle-open", factory: createCycleOpenExtension({ repo: repoRoot, home, cwd }) },
        { name: "calendar-write", factory: createCalendarWriteExtension({ repo: repoRoot, home }) },
        { name: "ask-user", factory: createAskUserExtension() },
        { name: "lesson-card", factory: createLessonCardExtension() },
        { name: "cycle-info", factory: createCycleInfoExtension({ repo: repoRoot, home }) },
        { name: "shelf-info", factory: createShelfInfoExtension({ repo: repoRoot, home }) },
        { name: "cards-info", factory: createCardsInfoExtension({ repo: repoRoot, home }) },
        { name: "anki-push", factory: createAnkiPushExtension({ repo: repoRoot, home }) },
        { name: "book-pages", factory: createBookPagesExtension({ home }) },
        { name: "tool-search", factory: createToolSearchExtension() },
        { name: "mcp", factory: createMcpExtension() },
      ];

  const resourceLoader = new DefaultResourceLoader({
    cwd,
    agentDir: home,
    // Equivalent to the CLI flags --no-extensions/--no-skills/... : start from
    // nothing, then add back exactly what Xuegen wants. The CLI loads only the
    // `builtin:mcp` and `builtin:tool-search` extensions; codemode is not loaded.
    noExtensions: true,
    noSkills: true,
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
    additionalSkillPaths: skillPaths(home, readDisabledSkills(home), roleSkillFilter(role.current)),
    appendSystemPrompt: appendPrompts(home, role.current),
    // Named inline extensions so the startup diagnostics (and the smoke test)
    // show `<inline:tool-search>` / `<inline:mcp>` instead of opaque indices.
    // The guard runs first so its check precedes every other `tool_call`
    // handler.
    extensionFactories,
  });
  await resourceLoader.reload();

  // `projectTrusted: false` is the SDK equivalent of the CLI's `--no-approve`:
  // protected project resources (`.pi/*`, project settings) are skipped. MCP
  // servers and the deferred-exposure tools they expose still come from the
  // agent directory (`home`), not the project.
  const settingsManager = SettingsManager.create(cwd, home, { projectTrusted: false });

  const { session, modelFallbackMessage } = await createAgentSession({
    cwd,
    agentDir: home,
    resourceLoader,
    settingsManager,
    sessionManager,
  });

  // Pi never retries an error whose text mentions `billing`; OpenDesign answers a
  // temporary outage with `503 ... resolve Billing Scope`, so widen the rule here.
  withTransientRetry(session);

  // Emits session_start, which connects the MCP servers in the background and
  // lets the MCP extension activate tool_search for deferred-exposure servers.
  await session.bindExtensions({});

  // Tear the sandbox down (proxies, log monitor) when the session is replaced
  // or disposed. `dispose` is synchronous while `reset` is not, and the
  // process is leaving anyway — fire and forget.
  if (sandbox !== undefined) {
    const runner = sandbox;
    const dispose = session.dispose.bind(session);
    session.dispose = () => {
      dispose();
      void runner.reset();
    };
  }

  sessionId = session.sessionId;

  return modelFallbackMessage === undefined
    ? { session, cwd, home, role: role.current }
    : { session, cwd, home, role: role.current, modelFallbackMessage };
}

/**
 * List models usable with the configured credentials.
 *
 * `getAvailable()` resolves provider auth, but Pi marks a provider as
 * "configured" from static config alone (a fallback/placeholder status) before a
 * real credential is resolved, so a provider with no usable credential can still
 * appear (B6: the menu listed a dozen Claude models while only DeepSeek was
 * logged in). We drop any provider whose auth status has no real source, and
 * report a reason when the filtered list is empty.
 */
export async function listAvailableModels(
  session: AgentSession,
): Promise<{ models: ModelInfo[]; reason?: string }> {
  const available = await session.modelRuntime.getAvailable();
  const usable = new Set(
    [...new Set(available.map((model) => model.provider))].filter((provider) =>
      hasUsableAuth(session, provider),
    ),
  );
  const models = available
    .filter((model) => usable.has(model.provider))
    .map((model) => ({ provider: model.provider, id: model.id, name: model.name }));
  return models.length === 0 ? { models, reason: "还没有能用的模型。" } : { models };
}

/**
 * True when a provider has a real credential, not merely a config placeholder.
 *
 * Pi exposes the auth source: `stored` (a saved login), `runtime` (an API key
 * set this run), `environment`, `models_json_key`, and `models_json_command` are
 * all real; `fallback` and an absent status mean "no credential yet".
 */
function hasUsableAuth(session: AgentSession, provider: string): boolean {
  const status = session.modelRuntime.getProviderAuthStatus(provider);
  if (status.source === undefined || status.source === "fallback") return false;
  return status.configured;
}

/** Find a configured model by provider and id, or undefined when absent. */
export function findModel(session: AgentSession, provider: string, id: string) {
  return session.modelRuntime.getModel(provider, id);
}

/**
 * List the loaded skills as command-menu entries, excluding disabled ones.
 *
 * Sourced from the resource loader so a `/` entry always corresponds to a skill
 * the agent can actually invoke. Disabled skills are filtered here (not at load
 * time) so toggling one only needs a fresh `list-commands` call.
 */
export function listCommands(
  session: AgentSession,
  disabledSkills: string[],
  role?: SessionRole,
): CommandInfo[] {
  const disabled = new Set(disabledSkills);
  const keep = role === undefined ? undefined : roleSkillFilter(role);
  return session.resourceLoader
    .getSkills()
    .skills.filter((skill) => !disabled.has(skill.name) && (keep === undefined || keep(skill.name)))
    .map((skill) => ({ name: skill.name, description: skill.description ?? "", source: "skill" as const }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
