import { describe, expect, it } from "vitest";
import { fixDoubledSlashes } from "./math-segments.js";

describe("fixDoubledSlashes", () => {
  it("collapses doubled backslashes before commands, spaces and punctuation", () => {
    expect(fixDoubledSlashes(String.raw`1+\\left(\\frac12\\right)^m`)).toBe(
      String.raw`1+\left(\frac12\right)^m`,
    );
    expect(fixDoubledSlashes(String.raw`0,\\ 1,\\dots`)).toBe(String.raw`0,\ 1,\dots`);
    expect(fixDoubledSlashes(String.raw`a\\,b\\;c\\!d\\{e\\}`)).toBe(
      String.raw`a\,b\;c\!d\{e\}`,
    );
  });

  it("leaves formulas with begin untouched and keeps row breaks", () => {
    const cases = String.raw`\begin{cases} a \\ b \end{cases}`;
    expect(fixDoubledSlashes(cases)).toBe(cases);
    const matrix = String.raw`\begin{matrix} a \\ b \end{matrix}`;
    expect(fixDoubledSlashes(matrix)).toBe(matrix);
  });

  it("leaves doubled backslashes before digits, brackets and end alone", () => {
    expect(fixDoubledSlashes(String.raw`a\\2b`)).toBe(String.raw`a\\2b`);
    expect(fixDoubledSlashes(String.raw`a\\[2pt]b`)).toBe(String.raw`a\\[2pt]b`);
    expect(fixDoubledSlashes(String.raw`a\\`)).toBe(String.raw`a\\`);
    expect(fixDoubledSlashes(String.raw`a\left(b\right)`)).toBe(String.raw`a\left(b\right)`);
  });
});
