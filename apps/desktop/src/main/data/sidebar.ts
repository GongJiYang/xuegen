import type { DataResponse } from "../../shared/data-protocol.js";
import type { SidebarRequest, SidebarUpdateOp } from "../../shared/sidebar-layout.js";
import { readSidebar, updateSidebar } from "../../agent/sidebar-store.js";
import { readVaultRoot } from "./vault.js";

function systemErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && code !== "" ? code : null;
}

function sidebarErrorMessage(error: unknown): string {
  const code = systemErrorCode(error);
  if (code === null) return error instanceof Error ? error.message : String(error);
  if (code === "EACCES" || code === "EPERM" || code === "EROFS") {
    return "画布文件写不进去，看看这个文件夹是不是只读";
  }
  if (code === "ENOSPC") return "磁盘满了";
  return "画布文件现在读写不了";
}

function updateOpOf(request: Extract<SidebarRequest, { kind: "sidebar.update" }>): SidebarUpdateOp {
  const { kind, ...op } = request;
  void kind;
  return op;
}

export function sidebarRun(request: SidebarRequest): DataResponse {
  const vault = readVaultRoot();
  if (!vault) {
    return {
      ok: false,
      code: "vault-missing",
      error: "未配置知识库：请在终端运行 xuegen 并完成初始化。",
    };
  }
  try {
    if (request.kind === "sidebar.read") {
      return { ok: true, data: readSidebar(vault) };
    }
    return {
      ok: true,
      data: updateSidebar(vault, updateOpOf(request), new Date().toISOString()),
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("[main] 侧栏顺序操作失败:", detail, error);
    return { ok: false, code: "invalid-request", error: sidebarErrorMessage(error) };
  }
}
