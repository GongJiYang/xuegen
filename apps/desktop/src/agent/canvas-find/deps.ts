import type { CanvasDoc } from "../../shared/canvas-doc.js";
import type { FindProvider } from "./provider.js";

export interface CanvasFindDeps {
  readDoc(canvasId: string): CanvasDoc;
  provider: FindProvider | null;
  hasExaKey: boolean;
  exaKey?: string;
}
