import type { DataResponse } from "../../shared/data-protocol.js";
import type { CanvasRequest } from "../../shared/canvas-doc.js";
import type { CanvasCourseRequest } from "../../shared/canvas-course.js";
import { resolveHome } from "../../agent/environment.js";
import {
  createCanvas,
  listCanvases,
  listTrashedCanvases,
  patchCanvas,
  readCanvas,
  restoreCanvas,
  trashCanvas,
} from "../../agent/canvas-store.js";
import { readVaultRoot } from "./vault.js";
import { todayOverride } from "../today.js";
import { courseCanvasRun } from "./course-canvas.js";

function localDate(now: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function todayOf(): string {
  return todayOverride() ?? localDate(new Date());
}

function systemErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && code !== "" ? code : null;
}

function canvasErrorMessage(error: unknown): string {
  const code = systemErrorCode(error);
  if (code === null) return error instanceof Error ? error.message : String(error);
  if (code === "EACCES" || code === "EPERM" || code === "EROFS") {
    return "画布文件写不进去，看看这个文件夹是不是只读";
  }
  if (code === "ENOSPC") return "磁盘满了";
  return "画布文件现在读写不了";
}

export function canvasesRun(request: CanvasRequest | CanvasCourseRequest): DataResponse | Promise<DataResponse> {
  if (request.kind === "canvas.fromCourse" || request.kind === "canvas.fromCoursePreview" || request.kind === "canvas.openSubject" || request.kind === "canvas.startLesson" || request.kind === "canvas.sectionLessons" || request.kind === "canvas.assignSection" || request.kind === "canvas.unassignSection") {
    const vault = readVaultRoot();
    if (!vault) {
      return {
        ok: false,
        code: "vault-missing",
        error: "未配置知识库：请在终端运行 xuegen 并完成初始化。",
      };
    }
    return courseCanvasRun(request, vault, resolveHome());
  }
  const vault = readVaultRoot();
  if (!vault) {
    return {
      ok: false,
      code: "vault-missing",
      error: "未配置知识库：请在终端运行 xuegen 并完成初始化。",
    };
  }
  const home = resolveHome();
  const now = new Date().toISOString();
  try {
    switch (request.kind) {
      case "canvas.list":
        return { ok: true, data: listCanvases(vault) };
      case "canvas.read":
        return { ok: true, data: readCanvas(vault, request.id) };
      case "canvas.create":
        return {
          ok: true,
          data: createCanvas(
            vault,
            {
              title: request.title,
              subject: request.subject,
              today: todayOf(),
              now,
              ...(request.type === undefined ? {} : { type: request.type }),
            },
            home,
          ),
        };
      case "canvas.patch":
        return { ok: true, data: patchCanvas(vault, request.id, request.patch, now) };
      case "canvas.trash":
        return { ok: true, data: trashCanvas(vault, home, request.id) };
      case "canvas.trashList":
        return { ok: true, data: listTrashedCanvases(home) };
      case "canvas.restore":
        return { ok: true, data: restoreCanvas(vault, home, request.id) };
      default:
        return { ok: false, code: "invalid-request", error: "未知的画布请求。" };
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("[main] 画布操作失败:", detail, error);
    return { ok: false, code: "invalid-request", error: canvasErrorMessage(error) };
  }
}
