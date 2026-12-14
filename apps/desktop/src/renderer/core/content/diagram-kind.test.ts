import { describe, expect, it } from "vitest";
import { diagramKind } from "./diagram-kind.js";

describe("diagramKind", () => {
  it("names the kind from the first line of the Mermaid source", () => {
    expect(diagramKind("flowchart TD\n  A --> B")).toBe("流程图");
    expect(diagramKind("graph LR\n  A --> B")).toBe("流程图");
    expect(diagramKind("sequenceDiagram\n  A->>B: hi")).toBe("时序图");
    expect(diagramKind("mindmap\n  root")).toBe("思维导图");
    expect(diagramKind("classDiagram\n  A <|-- B")).toBe("关系图");
    expect(diagramKind("erDiagram\n  A ||--o{ B : has")).toBe("关系图");
  });

  it("skips leading blank lines and surrounding whitespace", () => {
    expect(diagramKind("\n  flowchart TD\n  A --> B")).toBe("流程图");
    expect(diagramKind("  sequenceDiagram  \n  A->>B: hi")).toBe("时序图");
  });

  it("has no kind for other or empty diagrams", () => {
    expect(diagramKind("stateDiagram-v2\n  A --> B")).toBeNull();
    expect(diagramKind("")).toBeNull();
    expect(diagramKind("   \n  ")).toBeNull();
  });
});
