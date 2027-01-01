/**
 * Data channel handler: routes one `DataRequest` to a skill script (or Anki,
 * or the skills inventory) and returns a `DataResponse`.
 *
 * This is the only place vault effects originate. Every request is mapped to a
 * whitelisted script subcommand; there is no generic "run this file" path, so a
 * malformed request cannot reach an unintended command.
 */

import type { DataRequest, DataResponse } from "../../shared/data-protocol.js";
import { assertNever } from "../../shared/protocol.js";
import { readSettings } from "../settings.js";
import { runScript, withToday } from "./scripts.js";
import { readVaultRoot } from "./vault.js";
import { fetchAnkiStatus } from "./anki.js";
import { skillsRequest } from "./handler-skills.js";
import { bookPageText } from "./book-page.js";
import { listReadingSources } from "./sources.js";
import { listOtherSessions, listSessions } from "./sessions.js";
import { isOwnSessionFile } from "../../agent/session-file.js";
import { sessionTrashRun } from "./session-trash.js";
import { checkRunResponse, lastCheck } from "./check.js";
import { courseAfterDone } from "./course-after-done.js";
import { listStudied } from "./studied.js";
import { readWikiPage } from "./wiki-page.js";
import { planUndoRun } from "./plan-undo.js";
import { historyRun } from "./history.js";
import { courseStopRun, prefsRemoveRun } from "./course-actions.js";
import { courseEndRun, courseFeedbackRun, courseFinishRun, courseRecordStatusRun, courseUnfinishRun } from "./course-end.js";
import { courseCompactRun } from "./course-compact.js";
import { cycleAcceptOf, cyclePreviewOf } from "./cycle-next.js";
import { resolveHome } from "../../agent/environment.js";
import { todayOverride } from "../today.js";
import { scriptCallFor, type ScriptCallKind } from "./script-args.js";
import { keysRunHosted } from "../keys/keys-run.js";
import { canvasesRun } from "./canvases.js";
import { sidebarRun } from "./sidebar.js";
import { materialsRun } from "./materials.js";
import { subjectCreateRun, subjectRenameRun } from "./subject-actions.js";

/**
 * A first full Anki sync writes hundreds of notes one round-trip at a time, so it
 * needs far more than the default 15 seconds; every other request keeps the default.
 */
const CARDS_SYNC_TIMEOUT_MS = 120_000;

/** The vault root, or a failure response when it is not configured. */
function requireVault(): { vault: string } | { failure: DataResponse } {
  const vault = readVaultRoot();
  if (!vault) {
    return {
      failure: {
        ok: false,
        code: "vault-missing",
        error: "未配置知识库：请在终端运行 xuegen 并完成初始化。",
      },
    };
  }
  return { vault };
}

/** Route a data request to its implementation. */
export async function handleDataRequest(request: DataRequest): Promise<DataResponse> {
  switch (request.kind) {
    case "anki.status":
      return { ok: true, data: await fetchAnkiStatus() };
    case "sessions.list": return { ok: true, data: listSessions(resolveHome(), request.current, Object.values(readSettings().courseSessions)) };
    case "sessions.exists": return { ok: true, data: isOwnSessionFile(resolveHome(), request.file) };
    case "sessions.others":
      return { ok: true, data: listOtherSessions(resolveHome(), request.current) };
    case "check.last": return { ok: true, data: lastCheck(resolveHome()) };
    case "sessions.studied":
      return { ok: true, data: listStudied(resolveHome(), request.date) };
    case "sessions.trash": case "sessions.trashList": case "sessions.restore":
      return sessionTrashRun(resolveHome(), request);
    case "keys.overview": case "keys.test": case "keys.save": case "keys.remove": case "keys.migrate": case "keys.tavily": case "keys.exa":
      return keysRunHosted(resolveHome(), request);
    case "skills.list": case "skills.setEnabled": case "skills.fetch": case "skills.review": case "skills.discard": return skillsRequest(request);
    case "canvas.list": case "canvas.read": case "canvas.create": case "canvas.patch": case "canvas.trash": case "canvas.trashList": case "canvas.restore": case "canvas.fromCourse": case "canvas.fromCoursePreview": case "canvas.openSubject": case "canvas.startLesson": case "canvas.sectionLessons": case "canvas.assignSection": case "canvas.unassignSection": return canvasesRun(request);
    case "sidebar.read": case "sidebar.update": return sidebarRun(request);
    case "canvas.addMaterial": case "material.choices": case "material.open": return materialsRun(request);
    case "shelf.pageText": {
      const vault = requireVault();
      if ("failure" in vault) return vault.failure;
      return bookPageText(vault.vault, request.course, request.from, request.to);
    }
    case "update.check": case "update.download": case "update.install":
      return { ok: false, code: "unknown", error: "更新请求只能由主进程处理。" };
    case "agent.restart":
      return { ok: false, code: "unknown", error: "重新启动请求只能由主进程处理。" };
    default:
      return handleScriptRequest(request);
  }
}

/** Kinds the data channel answers without a skill script (or only in the main process). */
type HandlerOnlyKind =
  | "anki.status"
  | "sessions.list" | "sessions.exists" | "sessions.trash" | "sessions.trashList" | "sessions.restore"
  | "sessions.others"
  | "check.last"
  | "sessions.studied"
  | "skills.list"
  | "skills.setEnabled"
  | "skills.fetch"
  | "skills.review"
  | "skills.discard" | "keys.overview" | "keys.test" | "keys.save" | "keys.remove" | "keys.migrate" | "keys.tavily" | "keys.exa"
  | "update.check" | "update.download" | "update.install" | "agent.restart"
  | "shelf.pageText" | "canvas.list" | "canvas.read" | "canvas.create" | "canvas.patch" | "canvas.trash" | "canvas.trashList" | "canvas.restore" | "canvas.fromCourse" | "canvas.fromCoursePreview" | "canvas.openSubject" | "canvas.startLesson" | "canvas.sectionLessons" | "canvas.assignSection" | "canvas.unassignSection" | "canvas.addMaterial" | "material.choices" | "material.open" | "sidebar.read" | "sidebar.update";

/** Requests that call a skill script and need a configured vault. */
type ScriptRequest = Exclude<DataRequest, { kind: HandlerOnlyKind }>;

/** Requests that still need their own code here (`scriptCallFor` returned null). */
type OwnScriptRequest = Exclude<ScriptRequest, { kind: ScriptCallKind }>;

/** Requests that call a skill script and need a configured vault. */
async function handleScriptRequest(request: ScriptRequest): Promise<DataResponse> {
  const vault = requireVault();
  if ("failure" in vault) return vault.failure;

  const today = todayOverride();
  if (request.kind === "subject.create") return subjectCreateRun(vault.vault, request.title, today);
  const call = scriptCallFor(request, vault.vault, today);
  if (call !== null) return runScript(call.script, call.args);

  // scriptCallFor 返回 null，说明这个 kind 除了调脚本还有别的活；剩下的都在下面的
  // switch 里，由 TypeScript 保证漏一个就编译不过。
  const own = request as OwnScriptRequest;

  // The XUEGEN_TODAY override is injected as `--today` only into script calls
  // that carry no date of their own *and* whose script accepts the flag
  // (bookshelf.mjs: every command). A request that already
  // carries a date — the renderer computed it with the same override — and a
  // script without the flag (flashcards.mjs, anki-sync.mjs) are both left
  // exactly as before.
  switch (own.kind) {
    case "reading.sources":
      return { ok: true, data: listReadingSources(vault.vault) };
    case "shelf.list": {
      // The optional range asks the script for each book's `schedule` rows;
      // the protocol validator already guarantees from/to come as a pair.
      const args = ["list", vault.vault, "--json"];
      if (own.from !== undefined && own.to !== undefined) {
        args.push("--from", own.from, "--to", own.to);
      }
      return runScript("reading/bookshelf.mjs", withToday(args, today));
    }
    case "course.afterDone":
      return courseAfterDone(vault.vault, own);
    case "cards.sync": {
      const args = ["push", vault.vault, "--json"];
      if (own.dryRun) args.push("--dry-run");
      return runScript("wiki-save/anki-sync.mjs", args, { timeoutMs: CARDS_SYNC_TIMEOUT_MS });
    }
    case "cycle.accept": {
      const result = await runScript("cycle-plan/cycle.mjs", [
        "accept",
        vault.vault,
        own.cycle,
        "--json",
      ]);
      if (!result.ok) return result;
      return { ok: true, data: cycleAcceptOf(result.data) };
    }
    case "cycle.preview": {
      const result = await runScript("cycle-plan/cycle.mjs", [
        "preview",
        vault.vault,
        "--from",
        own.from,
        "--start",
        own.start,
        "--main",
        own.main.join(","),
        "--json",
      ]);
      if (!result.ok) return result;
      return { ok: true, data: cyclePreviewOf(result.data) };
    }
    case "plan.undoable":
    case "plan.undo":
      return planUndoRun(vault.vault, own.since, own.kind === "plan.undo");
    case "history.list":
    case "history.undo":
      return historyRun(vault.vault, own);
    // 库检查只在用户点「重新检查」时跑；结果另存 <home>/check-last.json 供 check.last 读。
    case "check.run":
      return checkRunResponse(vault.vault, resolveHome());
    case "course.compactPreview":
    case "course.compactApply":
      return courseCompactRun(vault.vault, own);
    case "course.stop":
    case "course.resume":
      return courseStopRun(vault.vault, own.kind === "course.stop" ? "stop" : "resume", own.slug, today);
    case "course.end":
      return courseEndRun(vault.vault, own.slug, own.today, own.lesson);
    case "course.finish": return courseFinishRun(vault.vault, own);
    case "course.unfinish": return courseUnfinishRun(vault.vault, own.slug, own.record);
    case "course.recordStatus": return courseRecordStatusRun(vault.vault, own.slug, own.record);
    case "course.feedback": return courseFeedbackRun(vault.vault, own);
    case "prefs.remove":
      return prefsRemoveRun(vault.vault, own.subject, own.text);
    case "subject.rename":
      return subjectRenameRun(vault.vault, own);
    case "wiki.read":
      return readWikiPage(vault.vault, own.path);
    default:
      return assertNever(own);
  }
}

