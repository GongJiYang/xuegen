import { createContext } from "react";
import type { ThreadProps } from "../contract.js";

export type CanvasRenderMessage = ThreadProps["renderMessage"];

export const CanvasEndContext = createContext<CanvasRenderMessage | null>(null);
