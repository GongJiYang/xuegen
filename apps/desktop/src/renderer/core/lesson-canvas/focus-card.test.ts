import { describe, expect, it } from "vitest";
import { focusCardN, type FocusCard, type FocusCardInput } from "./focus-card.js";

const AREA = { left: 0, top: 56, right: 1000, bottom: 600 };

function card(n: number, y: number, height = 300, x = 60, width = 640): FocusCard {
  return { n, rect: { x, y, w: width, h: height } };
}

function pick(input: Partial<FocusCardInput>): number | null {
  return focusCardN({
    selected: null,
    current: null,
    cards: [card(1, 60), card(2, 424), card(3, 788)],
    view: { x: 0, y: 0, scale: 1 },
    area: AREA,
    ...input,
  });
}

describe("focusCardN", () => {
  it("没选中时看露出面积最大的那节", () => {
    expect(pick({ current: null })).toBe(1);
    expect(pick({ current: 1, view: { x: 0, y: -900, scale: 1 } })).toBe(3);
  });

  it("选中那节还露出一点就用它，完全移出去再用画面里那节", () => {
    const cards = [card(1, 500), card(2, 60)];
    expect(pick({ cards, selected: 1, current: 2 })).toBe(1);
    const movedOut = [card(1, -500), card(2, 60)];
    expect(pick({ cards: movedOut, selected: 1, current: 1 })).toBe(2);
  });

  it("现在记的那节完整露着就不变，几节都露着也不乱跳", () => {
    const view = { x: 0, y: 40, scale: 0.5 };
    const cards = [card(1, 60), card(2, 424), card(3, 788)];
    expect(pick({ cards, current: 2, view, area: { left: 0, top: 56, right: 1000, bottom: 700 } })).toBe(2);
  });

  it("露出面积一样大取靠上的那节", () => {
    const cards = [card(1, 300, 200), card(2, 100, 200)];
    expect(pick({ cards, current: null })).toBe(2);
  });

  it("一节都看不见时保持不变", () => {
    expect(pick({ current: 2, view: { x: 0, y: -3000, scale: 1 } })).toBe(2);
    expect(pick({ current: null, view: { x: 0, y: -3000, scale: 1 } })).toBeNull();
  });

  it("目录盖住的地方不算露出", () => {
    const area = { left: 264, top: 56, right: 1000, bottom: 600 };
    const covered = [card(1, 60, 300, 0, 250), card(2, 60, 300, 400, 200)];
    expect(pick({ cards: covered, selected: 1, current: 1, area })).toBe(2);
    const peeking = [card(1, 60, 300, 0, 300), card(2, 60, 300, 500, 200)];
    expect(pick({ cards: peeking, selected: 1, current: 2, area })).toBe(1);
  });

  it("只有一节且节号不是从 1 开始", () => {
    const cards = [card(5, 60)];
    expect(pick({ cards, current: null })).toBe(5);
    expect(pick({ cards, current: 5, view: { x: 0, y: -3000, scale: 1 } })).toBe(5);
  });
});
