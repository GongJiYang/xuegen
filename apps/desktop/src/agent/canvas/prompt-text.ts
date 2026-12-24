import { wrapUntrusted } from "../guard/untrusted.js";

export function wrappedMaterialText(materialTitle: string, text: string): string {
  return wrapUntrusted(`资料《${materialTitle}》`, [{ type: "text", text }])[0]?.text ?? "";
}
