import { createContext } from "react";
import type { ThreadProps } from "../contract.js";

export type CanvasRenderMessage = ThreadProps["renderMessage"];

export const CanvasEndContext = createContext<CanvasRenderMessage | null>(null);

export interface CanvasEndBar {
  open: boolean;
  setOpen(open: boolean): void;
  overlay: HTMLElement | null;
  composerTop: number | null;
}

export const CanvasEndBarContext = createContext<CanvasEndBar | null>(null);
