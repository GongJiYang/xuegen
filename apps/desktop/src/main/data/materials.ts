import type { DataResponse } from "../../shared/data-protocol.js";
import type { MaterialRequest } from "../../shared/material.js";
import type { RunExecFile } from "../../agent/tools/run-script.js";
import { addMaterial } from "../../agent/material/add.js";
import { materialChoices } from "../../agent/material/choices.js";
import { openMaterialFile, type OpenPath } from "./material-open.js";
import { readVaultRoot } from "./vault.js";

export async function materialsRun(
  request: MaterialRequest,
  exec?: RunExecFile,
  openPath?: OpenPath,
): Promise<DataResponse> {
  const vault = readVaultRoot();
  if (!vault) {
    return {
      ok: false,
      code: "vault-missing",
      error: "未配置知识库：请在终端运行 xuegen 并完成初始化。",
    };
  }
  try {
    if (request.kind === "material.choices") return { ok: true, data: materialChoices(vault) };
    if (request.kind === "material.open") {
      const open =
        openPath ??
        (async (): Promise<string> => "打开原文只能由主进程处理。");
      return await openMaterialFile(vault, request.file, open);
    }
    const options = exec === undefined ? {} : { exec };
    return { ok: true, data: await addMaterial(vault, request, options) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, code: "invalid-request", error: message };
  }
}
