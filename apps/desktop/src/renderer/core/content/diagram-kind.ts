const KINDS: ReadonlyArray<{ match: RegExp; kind: string }> = [
  { match: /^flowchart\b/, kind: "流程图" },
  { match: /^graph\b/, kind: "流程图" },
  { match: /^sequenceDiagram\b/, kind: "时序图" },
  { match: /^mindmap\b/, kind: "思维导图" },
  { match: /^classDiagram\b/, kind: "关系图" },
  { match: /^erDiagram\b/, kind: "关系图" },
];

export function diagramKind(code: string): string | null {
  const first = code
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line !== "");
  if (first === undefined) return null;
  return KINDS.find((entry) => entry.match.test(first))?.kind ?? null;
}
