import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import { useSessionGlossaries } from "./use-session-terms.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

function term(name: string, subject: string): DomainTerm {
  return {
    term: name,
    en: null,
    path: `/wiki/${subject}/${name}.md`,
    page: name,
    kind: "page",
    definition: null,
  };
}

function glossary(subject: string, name: string): DomainGlossary {
  return {
    subject,
    title: subject,
    summary: null,
    groups: [],
    other: [term(name, subject)],
  };
}

let captured: DomainGlossary[] | null = null;

function Harness({ ids }: { ids: readonly string[] }) {
  const loaded = useSessionGlossaries(ids);
  useEffect(() => {
    captured = loaded;
  });
  return null;
}

beforeEach(() => {
  captured = null;
  clientMock.data.mockReset();
});

afterEach(() => {
  cleanup();
  captured = null;
  vi.restoreAllMocks();
});

describe("useSessionGlossaries", () => {
  it("loads every subject's glossary", async () => {
    clientMock.data.mockImplementation((request: { subject: string }) =>
      Promise.resolve({ ok: true, data: glossary(request.subject, `${request.subject}术语`) }),
    );
    render(<Harness ids={["session-a", "session-b"]} />);
    await act(async () => {});
    expect((captured ?? []).map((item) => item.subject)).toEqual(["session-a", "session-b"]);
    expect(clientMock.data).toHaveBeenCalledTimes(2);
  });

  it("skips a subject whose request failed", async () => {
    clientMock.data.mockImplementation((request: { subject: string }) =>
      request.subject === "session-fail"
        ? Promise.resolve({ ok: false, code: "script-failed", error: "没有" })
        : Promise.resolve({ ok: true, data: glossary(request.subject, `${request.subject}术语`) }),
    );
    render(<Harness ids={["session-fail", "session-ok"]} />);
    await act(async () => {});
    expect((captured ?? []).map((item) => item.subject)).toEqual(["session-ok"]);
  });

  it("does not request the same subject again when the ids stay the same", async () => {
    clientMock.data.mockImplementation((request: { subject: string }) =>
      Promise.resolve({ ok: true, data: glossary(request.subject, `${request.subject}术语`) }),
    );
    const view = render(<Harness ids={["session-cache"]} />);
    await act(async () => {});
    expect(clientMock.data).toHaveBeenCalledTimes(1);

    await act(async () => {
      view.rerender(<Harness ids={["session-cache"]} />);
      await Promise.resolve();
    });
    expect(clientMock.data).toHaveBeenCalledTimes(1);
  });
});
