import type { NoticeItem } from "../../skins/contract.js";
import { strings } from "../strings.js";
import type { ChatState } from "./chat-reducer.js";
import { isAborted, modelErrorKind, translateModelError } from "./model-error.js";
import { retryDisplayOf } from "./retry-state.js";
import { troubleStrings } from "./trouble-strings.js";

const HAN = /[\u4e00-\u9fff]/;

export function errorKey(error: string): string {
  const kind = modelErrorKind(error);
  return kind === "generic" ? error.trim() : kind;
}

export function lastAnswerShows(state: ChatState, error: string): boolean {
  const last = [...state.messages].reverse().find((message) => message.role === "assistant");
  if (last?.errorMessage === undefined || retryDisplayOf(last).kind !== "error") return false;
  return errorKey(last.errorMessage) === errorKey(error);
}

function isStopError(error: string): boolean {
  const text = error.trim();
  return text === "已中止" || (!HAN.test(text) && isAborted(text));
}

export function visibleError(state: ChatState): string | null {
  for (let index = state.errors.length - 1; index >= 0; index -= 1) {
    const error = state.errors[index];
    if (error === undefined) continue;
    if (isStopError(error)) continue;
    if (lastAnswerShows(state, error)) continue;
    return error;
  }
  return null;
}

function stoppedTrouble(fatal: ChatState["fatal"]): NoticeItem {
  const repeated = fatal?.gaveUp === true;
  return {
    tone: "error",
    text: repeated ? troubleStrings.stoppedRepeated : troubleStrings.stopped,
    subtext: troubleStrings.stoppedNote,
    aboveInput: true,
    buttons: [{ kind: "restart", label: troubleStrings.restart, primary: true }],
    ...(fatal !== null && fatal.error.trim() !== "" ? { detail: fatal.error } : {}),
  };
}

function modelName(state: ChatState): string {
  return state.session?.model?.name ?? strings.topBar.modelPlaceholder;
}

function errorTrouble(error: string): NoticeItem {
  const buttons = [{ kind: "dismiss" as const, label: strings.chat.dismiss }];
  if (HAN.test(error)) {
    const cut = error.indexOf("：");
    if (cut !== -1) {
      const text = error.slice(0, cut).trim();
      const detail = error.slice(cut + 1).trim();
      if (text !== "" && detail !== "" && !HAN.test(detail)) {
        return { tone: "error", text, aboveInput: true, buttons, detail };
      }
    }
    return { tone: "error", text: error, aboveInput: true, buttons };
  }
  const kind = modelErrorKind(error);
  if (kind !== "generic" && kind !== "aborted") {
    const { summary, detail } = translateModelError(error);
    return {
      tone: "error",
      text: summary,
      aboveInput: true,
      buttons,
      ...(detail === null ? {} : { detail }),
    };
  }
  const detail = error.trim();
  return {
    tone: "error",
    text: troubleStrings.operationFailed,
    aboveInput: true,
    buttons,
    ...(detail === "" ? {} : { detail }),
  };
}

export function troubleFor(state: ChatState): NoticeItem | null {
  if (state.fatal !== null || state.agentStatus === "stopped") {
    return stoppedTrouble(state.fatal);
  }
  if (state.agentStatus === "starting") {
    return { tone: "info", text: troubleStrings.starting, aboveInput: true, busy: true };
  }
  if (state.agentStatus === "restarting" || state.agentStatus === "crashed") {
    return { tone: "info", text: troubleStrings.restarting, aboveInput: true, busy: true };
  }
  if (state.modelsReason !== null && state.models.length === 0) {
    return {
      tone: "error",
      text: troubleStrings.noModels,
      aboveInput: true,
      buttons: [{ kind: "keys", label: troubleStrings.fillKeys, primary: true }],
    };
  }
  if (state.swapped) {
    return {
      tone: "info",
      text: troubleStrings.swapped(modelName(state)),
      aboveInput: true,
      buttons: [
        { kind: "model", label: strings.chat.changeModel },
        { kind: "dismiss", label: troubleStrings.gotIt },
      ],
    };
  }
  const error = visibleError(state);
  if (error !== null) return errorTrouble(error);
  return null;
}
