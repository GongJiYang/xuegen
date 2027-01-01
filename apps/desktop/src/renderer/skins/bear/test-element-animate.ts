import { vi } from "vitest";

Element.prototype.animate ??= vi.fn(() => ({
  cancel: vi.fn(),
  finish: vi.fn(),
  play: vi.fn(),
  pause: vi.fn(),
  finished: Promise.resolve(),
})) as unknown as Element["animate"];
Element.prototype.getAnimations ??= vi.fn(() => []) as unknown as Element["getAnimations"];
