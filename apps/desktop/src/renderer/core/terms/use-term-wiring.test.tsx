import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DomainGlossary, DomainSubject } from "@shared/data-protocol.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

import { useTermWiring } from "./use-term-wiring.js";

const GLOSSARY: DomainGlossary = {
  subject: "discrete-old",
  title: "离散数学",
  summary: null,
  groups: [],
  other: [],
};

describe("useTermWiring", () => {
  beforeEach(() => {
    clientMock.data.mockReset();
    clientMock.data.mockResolvedValue({ ok: true, data: GLOSSARY });
  });

  it("旧课 slug 的 course 就是它，科目按 courseTitles 的名字查", async () => {
    const domains: DomainSubject[] = [
      {
        id: "discrete-old",
        title: "离散数学",
        pages: 0,
        terms: 0,
        hasSummary: false,
        latest: null,
        courses: [],
      },
    ];
    const { result } = renderHook(() =>
      useTermWiring(
        null,
        domains,
        { "old-course": "离散数学" },
        null,
        "old-course",
        false,
        { status: "ready", value: [] },
        vi.fn(),
      ),
    );
    expect(result.current.course).toBe("old-course");
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith({
        kind: "domain.glossary",
        subject: "discrete-old",
      }),
    );
  });
});
