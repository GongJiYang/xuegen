import {
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
} from "react";
import type { ChatMessage } from "@shared/protocol.js";
import type { AskOption } from "../../../shared/ask.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { AskContext, type AskScopeValue } from "../../core/chat/ask-context.js";
import { waitingAsk, type AskCard as AskCardData } from "../../core/chat/ask.js";
import { textMessage } from "../../core/chat/text-message.js";
import type { ThreadProps } from "../contract.js";
import { AskCard } from "./ask-card.js";

type DockStyle = Record<string, string | number>;

function roundText(messages: readonly ChatMessage[]): string {
  let lastUser = -1;
  for (let index = 0; index < messages.length; index += 1) {
    if (messages[index]?.role === "user") lastUser = index;
  }
  const parts: string[] = [];
  for (let index = lastUser + 1; index < messages.length; index += 1) {
    const message = messages[index];
    if (message?.role !== "assistant") continue;
    const text = message.markdown.trim();
    if (text !== "") parts.push(text);
  }
  return parts.join("\n\n");
}

function sameStyle(left: DockStyle, right: DockStyle): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => left[key] === right[key]);
}

function composerOf(host: HTMLElement): HTMLElement | null {
  const column = host.closest<HTMLElement>(".bear-column");
  return column?.querySelector<HTMLElement>(".bear-composer") ?? null;
}

function CanvasAskDockBody({
  card,
  scope,
  renderMessage,
  ending,
}: {
  card: AskCardData;
  scope: AskScopeValue;
  renderMessage: ThreadProps["renderMessage"];
  ending: boolean;
}): JSX.Element {
  const [locked, setLocked] = useState(false);
  const lockedRef = useRef(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState<DockStyle>({});

  const measure = useCallback(() => {
    const host = hostRef.current;
    if (host === null) return;
    const canvas = host.closest<HTMLElement>(".bear-canvas");
    const composer = composerOf(host);
    if (canvas === null || composer === null) return;
    const canvasRect = canvas.getBoundingClientRect();
    const composerRect = composer.getBoundingClientRect();
    const composerHeight = composer.offsetHeight || composerRect.height;
    const canvasHeight = canvas.clientHeight || canvasRect.height;
    const next: DockStyle = {};
    if (composerHeight > 0) next["--bear-composer-h"] = `${composerHeight}px`;
    if (canvasHeight > 0 && composerHeight > 0) {
      const composerTop =
        composerRect.height > 0 ? composerRect.top - canvasRect.top : canvasHeight - 20 - composerHeight;
      const bottom = canvasHeight - composerTop + 16;
      if (bottom > 0) next.bottom = bottom;
      const endingElement = canvas.querySelector<HTMLElement>(".bear-canvas-ending");
      const endingRect = endingElement?.getBoundingClientRect();
      const reserved =
        endingRect === undefined || endingRect.height === 0 ? 16 : endingRect.bottom - canvasRect.top + 8;
      const maxHeight = Math.floor(composerTop - 16 - reserved);
      if (maxHeight > 0) next.maxHeight = maxHeight;
    }
    setStyle((previous) => (sameStyle(previous, next) ? previous : next));
  }, []);

  useLayoutEffect(() => {
    measure();
    const host = hostRef.current;
    if (host === null || typeof ResizeObserver === "undefined") return;
    const canvas = host.closest<HTMLElement>(".bear-canvas");
    const composer = composerOf(host);
    const endingElement = canvas?.querySelector<HTMLElement>(".bear-canvas-ending") ?? null;
    const observer = new ResizeObserver(measure);
    if (composer !== null) observer.observe(composer);
    if (canvas !== null) observer.observe(canvas);
    if (endingElement !== null) observer.observe(endingElement);
    return () => observer.disconnect();
  }, [measure, ending]);

  const pick = (option: AskOption): void => {
    if (lockedRef.current) return;
    lockedRef.current = true;
    setLocked(true);
    scope.answer(option);
  };

  const round = roundText(scope.messages);
  const wrote =
    round === "" ? undefined : (
      <details className="bear-ask-wrote">
        <summary>{askStrings.wrote}</summary>
        <div className="bear-ask-wrote-body">
          <AskContext.Provider value={null}>
            {renderMessage(textMessage("canvas-ask-wrote", round, scope.messages), false)}
          </AskContext.Provider>
        </div>
      </details>
    );

  return (
    <div className="bear-canvas-ask-host" ref={hostRef} style={{ display: "contents" }}>
      <AskCard
        slot={{ card, onPick: pick, onSend: scope.send }}
        dock
        locked={locked}
        wrote={wrote}
        style={style as CSSProperties}
      />
    </div>
  );
}

export function CanvasAskDock({
  renderMessage,
  ending = false,
}: {
  renderMessage: ThreadProps["renderMessage"];
  ending?: boolean;
}): JSX.Element | null {
  const scope = useContext(AskContext);
  const card = scope === null ? null : waitingAsk(scope.messages);
  if (scope === null || card === null) return null;
  return (
    <CanvasAskDockBody
      key={card.toolCallId}
      card={card}
      scope={scope}
      renderMessage={renderMessage}
      ending={ending}
    />
  );
}
