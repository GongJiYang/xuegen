import type { HostToAgentMessage } from "../shared/protocol.js";
import { assertNever } from "../shared/protocol.js";
import {
  canvasAskCall,
  canvasFindCall,
  canvasFinishCall,
  canvasGradeCall,
  canvasLinkCall,
  canvasReviewCall,
  canvasTeachCall,
  exerciseCall,
  lessonCall,
  materialSplitCall,
  routeReadCall,
  type SideCallContext,
} from "./side-calls.js";

type SideCallMessage = Extract<
  HostToAgentMessage,
  {
    type:
      | "exercise"
      | "route-read"
      | "material-split"
      | "canvas-teach"
      | "canvas-ask"
      | "canvas-grade"
      | "canvas-link"
      | "canvas-review"
      | "canvas-find"
      | "canvas-finish"
      | "lesson-call";
  }
>;

export function isSideCallMessage(message: HostToAgentMessage): message is SideCallMessage {
  switch (message.type) {
    case "exercise":
    case "route-read":
    case "material-split":
    case "canvas-teach":
    case "canvas-ask":
    case "canvas-grade":
    case "canvas-link":
    case "canvas-review":
    case "canvas-find":
    case "canvas-finish":
    case "lesson-call":
      return true;
    default:
      return false;
  }
}

export function runSideCall(message: SideCallMessage, ctx: SideCallContext): void {
  switch (message.type) {
    case "exercise":
      void exerciseCall(message, ctx);
      return;
    case "route-read":
      void routeReadCall(message, ctx);
      return;
    case "material-split":
      void materialSplitCall(message, ctx);
      return;
    case "canvas-teach":
      void canvasTeachCall(message, ctx);
      return;
    case "canvas-ask":
      void canvasAskCall(message, ctx);
      return;
    case "canvas-grade":
      void canvasGradeCall(message, ctx);
      return;
    case "canvas-link":
      void canvasLinkCall(message, ctx);
      return;
    case "canvas-review":
      void canvasReviewCall(message, ctx);
      return;
    case "canvas-find":
      void canvasFindCall(message, ctx);
      return;
    case "canvas-finish":
      void canvasFinishCall(message, ctx);
      return;
    case "lesson-call":
      void lessonCall(message, ctx);
      return;
    default:
      assertNever(message);
  }
}
