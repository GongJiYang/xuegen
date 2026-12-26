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
import type { CanvasComposerBox } from "./canvas-composer-box.js";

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

function CanvasAskDockBody({
  card,
  scope,
  renderMessage,
  ending,
  endingOpen,
  composer,
}: {
  card: AskCardData;
  scope: AskScopeValue;
  renderMessage: ThreadProps["renderMessage"];
  ending: boolean;
  endingOpen: boolean;
  composer: CanvasComposerBox | null;
}): JSX.Element {
  const [locked, setLocked] = useState(false);
  const lockedRef = useRef(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [endingBox, setEndingBox] = useState<{ bottom: number | null; narrow: boolean }>({
    bottom: null,
    narrow: false,
  });

  const measureEnding = useCallback(() => {
    const host = hostRef.current;
    if (host === null) return;
    const canvas = host.closest<HTMLElement>(".bear-canvas");
    if (canvas === null) return;
    const narrow = canvas.hasAttribute("data-end-bar");
    const endingElement = canvas.querySelector<HTMLElement>(".bear-canvas-ending");
    if (endingElement === null) {
      setEndingBox((previous) =>
        previous.bottom === null && previous.narrow === narrow ? previous : { bottom: null, narrow },
      );
      return;
    }
    const endingRect = endingElement.getBoundingClientRect();
    const next =
      endingRect.height > 0 ? endingRect.bottom - canvas.getBoundingClientRect().top : null;
    setEndingBox((previous) =>
      previous.bottom === next && previous.narrow === narrow ? previous : { bottom: next, narrow },
    );
  }, []);

  useLayoutEffect(() => {
    measureEnding();
    const host = hostRef.current;
    if (host === null || typeof ResizeObserver === "undefined") return;
    const canvas = host.closest<HTMLElement>(".bear-canvas");
    const endingElement = canvas?.querySelector<HTMLElement>(".bear-canvas-ending") ?? null;
    const observer = new ResizeObserver(measureEnding);
    if (endingElement !== null) observer.observe(endingElement);
    return () => observer.disconnect();
  }, [measureEnding, ending, endingOpen, composer]);

  const pick = (option: AskOption): void => {
    if (lockedRef.current) return;
    lockedRef.current = true;
    setLocked(true);
    scope.answer(option);
  };

  const style: DockStyle = {};
  if (composer !== null) {
    style.left = `${composer.left}px`;
    style.width = `${composer.width}px`;
    style.transform = "none";
    style.bottom = `${composer.bottom}px`;
    const reserved =
      endingBox.bottom !== null
        ? endingBox.bottom + 8
        : ending && endingBox.narrow
          ? 48
          : 16;
    const available = Math.floor(composer.top - 16 - reserved);
    style.maxHeight = `${Math.max(160, available)}px`;
  }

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
  endingOpen = false,
  composer = null,
}: {
  renderMessage: ThreadProps["renderMessage"];
  ending?: boolean;
  endingOpen?: boolean;
  composer?: CanvasComposerBox | null;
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
      endingOpen={endingOpen}
      composer={composer}
    />
  );
}
