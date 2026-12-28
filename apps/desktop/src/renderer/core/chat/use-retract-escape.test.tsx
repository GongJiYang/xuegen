import type { RefObject } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { useRetractEscape } from "./use-retract-escape.js";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

function setup(options: { enabled?: boolean; blockers?: string } = {}) {
  const root = document.createElement("div");
  const field = document.createElement("textarea");
  const canvas = document.createElement("div");
  canvas.tabIndex = -1;
  root.append(field);
  document.body.append(root, canvas);
  const rootRef: RefObject<HTMLElement | null> = { current: root };
  const fieldRef: RefObject<HTMLTextAreaElement | null> = { current: field };
  const onEscape = vi.fn();
  renderHook(() =>
    useRetractEscape({
      enabled: options.enabled ?? true,
      rootRef,
      fieldRef,
      onEscape,
      ...(options.blockers === undefined ? {} : { blockers: options.blockers }),
    }),
  );
  return { root, field, canvas, onEscape };
}

function escape(target: EventTarget = window, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe("useRetractEscape", () => {
  it("calls onEscape on Escape in the capture phase and prevents the default action", () => {
    const { canvas, onEscape } = setup();
    const bubble = vi.fn();
    document.body.addEventListener("keydown", bubble);
    canvas.focus();
    const event = escape(canvas);
    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(bubble).not.toHaveBeenCalled();
    document.body.removeEventListener("keydown", bubble);
  });

  it("does nothing when disabled", () => {
    const { onEscape, canvas } = setup({ enabled: false });
    canvas.focus();
    escape(canvas);
    expect(onEscape).not.toHaveBeenCalled();
  });

  it("ignores other keys, modifier combinations, repeats, IME and prevented events", () => {
    const { onEscape, canvas } = setup();
    canvas.focus();
    escape(canvas, { key: "Enter" });
    escape(canvas, { key: "Escape", metaKey: true });
    escape(canvas, { key: "Escape", ctrlKey: true });
    escape(canvas, { key: "Escape", altKey: true });
    escape(canvas, { key: "Escape", shiftKey: true });
    escape(canvas, { key: "Escape", repeat: true });
    fireEvent.keyDown(canvas, { key: "Escape", isComposing: true });
    fireEvent.keyDown(canvas, { key: "Escape", keyCode: 229 });
    const prevented = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    prevented.preventDefault();
    act(() => {
      canvas.dispatchEvent(prevented);
    });
    expect(onEscape).not.toHaveBeenCalled();
  });

  it("ignores Escape while the composer root is hidden", () => {
    const { root, onEscape, canvas } = setup();
    root.setAttribute("hidden", "");
    canvas.focus();
    escape(canvas);
    expect(onEscape).not.toHaveBeenCalled();
  });

  it("ignores Escape focused in the composer field or any other input", () => {
    const { field, onEscape, canvas } = setup();
    field.focus();
    escape(field);
    const input = document.createElement("input");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    editable.tabIndex = 0;
    document.body.append(input, editable);
    input.focus();
    escape(input);
    editable.focus();
    escape(editable);
    expect(onEscape).not.toHaveBeenCalled();
    canvas.focus();
    escape(canvas);
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it("leaves Escape to an open blocker, including selectors supplied by the skin", () => {
    const { onEscape, canvas } = setup({
      blockers: ".bear-canvas-sel-float, [data-floating], [data-asks-open='user']",
    });
    canvas.focus();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const menu = document.createElement("div");
    menu.className = "bear-menu";
    const float = document.createElement("div");
    float.className = "bear-canvas-sel-float";
    const today = document.createElement("div");
    today.setAttribute("data-floating", "");
    const userAsk = document.createElement("div");
    userAsk.setAttribute("data-asks-open", "user");
    document.body.append(dialog, menu, float, today, userAsk);
    for (const blocker of [dialog, menu, float, today, userAsk]) {
      const event = escape(canvas);
      expect(event.defaultPrevented).toBe(false);
      blocker.remove();
    }
    expect(onEscape).not.toHaveBeenCalled();
    const autoAsk = document.createElement("div");
    autoAsk.setAttribute("data-asks-open", "auto");
    document.body.append(autoAsk);
    escape(canvas);
    expect(onEscape).toHaveBeenCalledTimes(1);
  });
});
