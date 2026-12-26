import { describe, expect, it } from "vitest";
import { foldExpanded, foldHasText, isFoldShortcut, isPrintableKey } from "./fold.js";

describe("canvas fold rules", () => {
  it("expands when the user expanded it, there is text, or something forces it open", () => {
    expect(foldExpanded({ userExpanded: false, hasText: false, forced: false })).toBe(false);
    expect(foldExpanded({ userExpanded: true, hasText: false, forced: false })).toBe(true);
    expect(foldExpanded({ userExpanded: false, hasText: true, forced: false })).toBe(true);
    expect(foldExpanded({ userExpanded: false, hasText: false, forced: true })).toBe(true);
  });

  it("treats whitespace as empty text", () => {
    expect(foldHasText("")).toBe(false);
    expect(foldHasText("   ")).toBe(false);
    expect(foldHasText(" abc ")).toBe(true);
  });

  it("recognises ⌘J and Ctrl+J without Alt or Shift", () => {
    expect(isFoldShortcut({ key: "j", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false })).toBe(true);
    expect(isFoldShortcut({ key: "J", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false })).toBe(true);
    expect(isFoldShortcut({ key: "j", metaKey: true, ctrlKey: false, altKey: true, shiftKey: false })).toBe(false);
    expect(isFoldShortcut({ key: "j", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false })).toBe(false);
  });

  it("only treats a printable, non-space key without modifiers as direct typing", () => {
    expect(isPrintableKey({ key: "a", metaKey: false, ctrlKey: false, altKey: false })).toBe(true);
    expect(isPrintableKey({ key: "中", metaKey: false, ctrlKey: false, altKey: false })).toBe(true);
    expect(isPrintableKey({ key: " ", metaKey: false, ctrlKey: false, altKey: false })).toBe(false);
    expect(isPrintableKey({ key: "c", metaKey: true, ctrlKey: false, altKey: false })).toBe(false);
    expect(isPrintableKey({ key: "ArrowLeft", metaKey: false, ctrlKey: false, altKey: false })).toBe(false);
    expect(isPrintableKey({ key: "Backspace", metaKey: false, ctrlKey: false, altKey: false })).toBe(false);
  });
});
