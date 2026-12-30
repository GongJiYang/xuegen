import { describe, expect, it } from "vitest";
import { isTextTarget, undoShortcutOf } from "./undo-shortcut.js";

function key(over: Partial<{ key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) {
  return {
    key: "z",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...over,
  };
}

describe("undo-shortcut", () => {
  it("⌘Z 和 Ctrl+Z 是撤回，加 Shift 是重做，大小写都认", () => {
    expect(undoShortcutOf(key({ metaKey: true }))).toBe("undo");
    expect(undoShortcutOf(key({ ctrlKey: true }))).toBe("undo");
    expect(undoShortcutOf(key({ metaKey: true, shiftKey: true }))).toBe("redo");
    expect(undoShortcutOf(key({ ctrlKey: true, shiftKey: true }))).toBe("redo");
    expect(undoShortcutOf(key({ metaKey: true, key: "Z" }))).toBe("undo");
    expect(undoShortcutOf(key({ ctrlKey: true, key: "Z", shiftKey: true }))).toBe("redo");
  });

  it("带 Alt、没有 ⌘ / Ctrl、别的键都不算", () => {
    expect(undoShortcutOf(key({ metaKey: true, altKey: true }))).toBeNull();
    expect(undoShortcutOf(key({ ctrlKey: true, altKey: true, shiftKey: true }))).toBeNull();
    expect(undoShortcutOf(key())).toBeNull();
    expect(undoShortcutOf(key({ shiftKey: true }))).toBeNull();
    expect(undoShortcutOf(key({ metaKey: true, key: "y" }))).toBeNull();
    expect(undoShortcutOf(key({ metaKey: true, key: "l" }))).toBeNull();
  });

  it("isTextTarget 认 input、textarea、select、contenteditable，contenteditable=false 和普通元素不算", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    const editableChild = document.createElement("span");
    editable.appendChild(editableChild);
    const notEditable = document.createElement("div");
    notEditable.setAttribute("contenteditable", "false");
    const notEditableChild = document.createElement("span");
    notEditable.appendChild(notEditableChild);
    const plain = document.createElement("div");
    expect(isTextTarget(input)).toBe(true);
    expect(isTextTarget(textarea)).toBe(true);
    expect(isTextTarget(select)).toBe(true);
    expect(isTextTarget(editable)).toBe(true);
    expect(isTextTarget(editableChild)).toBe(true);
    expect(isTextTarget(notEditable)).toBe(false);
    expect(isTextTarget(notEditableChild)).toBe(false);
    expect(isTextTarget(plain)).toBe(false);
    expect(isTextTarget(null)).toBe(false);
  });
});
