/**
 * Bear motion preset.
 *
 * core guarantees reduced motion never reaches a preset, so every animatable
 * intent must return a cancellable handle against a real element — including in
 * jsdom, where `motion` falls back to a JS driver. `expand`/`collapse` are
 * delegated to the Animate UI primitives, so the preset returns null for them.
 */

import { describe, expect, it, vi } from "vitest";
import { bearMotion } from "./motion.js";
import { DUR, EASE_EM } from "./motion-tokens.js";

describe("bearMotion", () => {
  it("returns a cancellable handle for appear / confirm / busy / alert", () => {
    const element = document.createElement("div");
    document.body.append(element);
    for (const intent of ["appear", "confirm", "busy", "alert"] as const) {
      const handle = bearMotion.run(intent, element);
      expect(handle).not.toBeNull();
      expect(() => handle?.cancel()).not.toThrow();
    }
    element.remove();
  });

  it("animates width for a progress intent with a value, ignores one without", () => {
    const element = document.createElement("div");
    document.body.append(element);
    const handle = bearMotion.run("progress", element, { value: 60, from: 20 });
    expect(handle).not.toBeNull();
    handle?.cancel();
    expect(bearMotion.run("progress", element)).toBeNull();
    element.remove();
  });

  it("leaves expand/collapse to the Animate UI primitives", () => {
    const element = document.createElement("div");
    document.body.append(element);
    expect(bearMotion.run("expand", element)).toBeNull();
    expect(bearMotion.run("collapse", element)).toBeNull();
    element.remove();
  });

  it("uses the shared durations, easing and busy opacity", async () => {
    vi.resetModules();
    const animate = vi.fn(() => ({ cancel: vi.fn() }));
    vi.doMock("motion", () => ({ animate }));
    const { bearMotion: preset } = await import("./motion.js");
    const element = document.createElement("div");
    document.body.append(element);
    preset.run("appear", element);
    expect(animate).toHaveBeenLastCalledWith(element, { opacity: [0, 1] }, { duration: DUR.base, ease: "easeOut" });
    preset.run("confirm", element);
    expect(animate).toHaveBeenLastCalledWith(
      element,
      { color: ["#1aa3ff", expect.any(String)] },
      { duration: DUR.enter, ease: "easeOut" },
    );
    preset.run("busy", element);
    expect(animate).toHaveBeenLastCalledWith(
      element,
      { opacity: [1, 0.45] },
      { duration: 0.9, repeat: Infinity, repeatType: "reverse" },
    );
    preset.run("progress", element, { value: 60, from: 20 });
    expect(animate).toHaveBeenLastCalledWith(
      element,
      { width: ["20%", "60%"] },
      { duration: DUR.long, ease: EASE_EM },
    );
    preset.run("alert", element);
    expect(animate).toHaveBeenLastCalledWith(
      element,
      { opacity: [1, 0.35, 1] },
      { duration: DUR.base, ease: "easeOut" },
    );
    vi.doUnmock("motion");
    element.remove();
  });
});
