import { realpathSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import type { DataResponse } from "../../shared/data-protocol.js";
import { isVaultFilePath } from "../../shared/material.js";

export type OpenPath = (path: string) => Promise<string>;

function withinDir(child: string, parent: string): boolean {
  return child === parent || child.startsWith(`${parent}${sep}`);
}

function realDir(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

export async function openMaterialFile(
  vault: string,
  file: string,
  openPath: OpenPath,
): Promise<DataResponse> {
  if (!isVaultFilePath(file)) throw new Error("只能打开库里的 raw/ 或 clippings/ 文件。");
  let real: string;
  try {
    real = realpathSync(join(vault, file));
  } catch {
    throw new Error("找不到文件。");
  }
  const vaultReal = realDir(vault);
  const rawReal = realDir(join(vault, "raw"));
  const clippingsReal = realDir(join(vault, "clippings"));
  const allowed =
    vaultReal !== null &&
    ((rawReal !== null && withinDir(real, rawReal) && withinDir(rawReal, vaultReal)) ||
      (clippingsReal !== null && withinDir(real, clippingsReal) && withinDir(clippingsReal, vaultReal)));
  if (!allowed) throw new Error("只能打开库里的 raw/ 或 clippings/ 文件。");
  if (!statSync(real).isFile()) throw new Error("找不到文件。");
  const result = await openPath(real);
  if (result !== "") throw new Error(result);
  return { ok: true, data: { file } };
}
