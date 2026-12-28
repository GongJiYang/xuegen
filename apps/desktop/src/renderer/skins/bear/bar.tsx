import { useLayoutEffect, useRef, useState, type JSX } from "react";
import type { ShellProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { useCanvasBar } from "../../core/lesson-canvas/canvas-bar.js";
import { ContextButton } from "./context-button.js";
import { MoreMenu } from "./menu.js";
import { SessionsButton } from "./sessions-popover.js";
import { ViewModeButton } from "./view-mode-button.js";

function outlineText(shown: number, total: number | null): string {
  return total === null
    ? `${canvasStrings.outline} ${shown}`
    : `${canvasStrings.outline} ${shown} / ${total} ›`;
}

export function Bar({
  props,
  hasDrawer,
  drawerOpen,
  onDrawerOpenChange,
}: {
  props: ShellProps;
  hasDrawer: boolean;
  drawerOpen: boolean;
  onDrawerOpenChange(next: boolean): void;
}): JSX.Element {
  const barRef = useRef<HTMLElement | null>(null);
  const [barWidth, setBarWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = barRef.current;
    if (element === null) return;
    const measure = (): void => {
      const next = element.clientWidth;
      if (next <= 0) return;
      setBarWidth((previous) => (previous === next ? previous : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const canvasBar = useCanvasBar();
  const focusMode = props.focusMode;
  const narrow = barWidth !== null && barWidth < 840;
  const compact = canvasBar !== null && narrow;
  const showContext = !focusMode && props.hideContext !== true;
  return (
    <header className="bear-bar" ref={barRef} data-canvas-bar={canvasBar !== null ? "" : undefined}>
      {canvasBar !== null && !canvasBar.viewOnly && (
        <button
          type="button"
          className="bear-btn bear-btn-ghost bear-bar-outline"
          aria-label={canvasStrings.showOutline}
          aria-expanded={canvasBar.outlineOpen}
          onClick={canvasBar.toggleOutline}
        >
          {outlineText(canvasBar.shown, canvasBar.total)}
        </button>
      )}
      {!focusMode && (
        <SessionsButton sessions={props.sessions} control={props.control} title={props.sessionTitle} />
      )}
      <span className="bear-bar-gap" />
      {canvasBar !== null && (
        <>
          <button
            type="button"
            className="bear-btn bear-btn-primary bear-bar-generate"
            disabled={!canvasBar.canGenerate}
            onClick={canvasBar.next}
          >
            {canvasBar.writing ? canvasStrings.writing : canvasStrings.generate}
          </button>
          {!compact && (
            <span className="bear-bar-zoom">
              <button
                type="button"
                className="bear-float-btn"
                aria-label={canvasStrings.zoomOut}
                onClick={canvasBar.zoomOut}
              >
                −
              </button>
              <span>{Math.round(canvasBar.scale * 100)}%</span>
              <button
                type="button"
                className="bear-float-btn"
                aria-label={canvasStrings.zoomIn}
                onClick={canvasBar.zoomIn}
              >
                ＋
              </button>
              <button type="button" className="bear-float-btn" onClick={canvasBar.fitAll}>
                {canvasStrings.fitAll}
              </button>
            </span>
          )}
          <ViewModeButton
            className="bear-btn bear-btn-ghost bear-view-btn"
            pressed={canvasBar.viewOnly}
            onToggle={canvasBar.toggleView}
            label={canvasStrings.view}
            title={canvasStrings.viewTitle}
          />
        </>
      )}
      {!focusMode && (
        <>
          {!compact && showContext && <ContextButton contextUsage={props.contextUsage} />}
          {props.planbook !== null && (
            <button type="button" className="bear-btn bear-btn-ghost" onClick={props.onToggleChat}>
              {props.chatLabel ?? (props.chatOpen ? strings.planbook.chatHide : strings.planbook.chatShow)}
            </button>
          )}
          {hasDrawer && (
            <button
              type="button"
              className="bear-btn bear-btn-ghost"
              onClick={() => onDrawerOpenChange(!drawerOpen)}
            >
              {strings.topBar.coursesAndPlans}
            </button>
          )}
        </>
      )}
      <MoreMenu
        skins={props.skins}
        activeSkin={props.activeSkin}
        onSelectSkin={props.onSelectSkin}
        bodyFont={props.bodyFont}
        onBodyFont={props.onBodyFont}
        bodyScale={props.bodyScale}
        onBodyScale={props.onBodyScale}
        models={props.models}
        currentModel={props.currentModel}
        onSelectModel={props.onSelectModel}
        thinkingLevel={props.thinkingLevel}
        thinkingLevels={props.thinkingLevels}
        onSelectThinking={props.onSelectThinking}
        onNewSession={props.onNewSession}
        onOpenSessions={props.onOpenSessions}
        history={props.history}
        focusMode={focusMode}
        onToggleFocus={props.onToggleFocus}
        canvas={compact ? canvasBar : null}
        contextUsage={props.contextUsage}
        showContext={showContext}
      />
    </header>
  );
}
