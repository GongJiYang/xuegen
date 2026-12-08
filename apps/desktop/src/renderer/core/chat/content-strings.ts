/**
 * Copy for content placeholders shown while an answer is streaming.
 *
 * Kept separate from `core/strings.ts` (already at its line limit); the texts
 * only ever appear inside a still-writing block.
 */

export const contentStrings = {
  pending: {
    table: "表格生成中",
    math: "公式生成中",
    mermaid: "图生成中",
  },
} as const;
