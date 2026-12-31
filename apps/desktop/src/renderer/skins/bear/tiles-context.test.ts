import { describe, expect, it, vi } from "vitest";
import { withDomain, type DomainsSink } from "./tiles-context.js";

const sink: DomainsSink = {
  domains: [{ id: "os", title: "操作系统", courses: ["os-course"] }],
  open: vi.fn(),
  bookSubjects: { book: "os" },
};

describe("withDomain", () => {
  it("新建的科目马上接在侧栏科目后面，别的数据不动", () => {
    const next = withDomain(sink, "subject-20261231-1", "线性代数");
    expect(next?.domains.map((domain) => domain.title)).toEqual(["操作系统", "线性代数"]);
    expect(next?.bookSubjects).toEqual({ book: "os" });
    expect(sink.domains).toHaveLength(1);
  });

  it("打开的是已有科目、或科目还没读出来时原样返回", () => {
    expect(withDomain(sink, "os", "操作系统")).toBe(sink);
    expect(withDomain(null, "os", "操作系统")).toBeNull();
  });
});
