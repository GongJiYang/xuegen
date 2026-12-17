import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import type { AgentToHostMessage } from "@shared/protocol.js";
import type { SubjectOutline } from "@shared/subject-outline.js";
import { VaultReloadProvider } from "../board/reload-registry.js";
import { useVaultReloadTriggers } from "../board/use-vault-reload.js";
import { setTodayOverride } from "../today.js";
import { useSubjectOutline, type SubjectOutlineResource } from "./use-subject-outline.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn(), listeners: [] as ((event: unknown) => void)[] }));
vi.mock("../client.js", () => ({
  data: clientMock.data,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

function emitVaultChanged(): void {
  const event: AgentToHostMessage = { type: "vault-changed" };
  act(() => {
    for (const listener of [...clientMock.listeners]) listener(event);
  });
}

function outlineCalls(): number {
  return clientMock.data.mock.calls.filter(([request]) => request.kind === "subject.outline").length;
}

const OUTLINE: SubjectOutline = {
  subject: { id: "discrete-math", title: "离散数学" },
  courses: [],
  concepts: [],
};

let resource: SubjectOutlineResource | null = null;

function Harness({ subject }: { subject: string | null }) {
  useVaultReloadTriggers(false);
  const current = useSubjectOutline(subject);
  useEffect(() => {
    resource = current;
  });
  return null;
}

function mount(subject: string | null) {
  return render(
    <VaultReloadProvider>
      <Harness subject={subject} />
    </VaultReloadProvider>,
  );
}

beforeEach(() => {
  setTodayOverride("2026-11-17");
  resource = null;
  clientMock.listeners.length = 0;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) =>
    Promise.resolve({ ok: true, data: request.kind === "course.today" ? [] : OUTLINE }),
  );
});

afterEach(() => {
  setTodayOverride(null);
});

describe("useSubjectOutline", () => {
  it("没有科目时不发请求，直接 ready null", async () => {
    mount(null);
    await waitFor(() => expect(resource?.state.status).toBe("ready"));
    expect(clientMock.data).not.toHaveBeenCalled();
    expect(resource?.state).toEqual({ status: "ready", value: null });
  });

  it("有科目时按 subject.outline 取数并切成视图", async () => {
    mount("discrete-math");
    await waitFor(() => expect(resource?.state.status).toBe("ready"));
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "subject.outline",
      subject: "discrete-math",
      today: "2026-11-17",
    });
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "course.today", today: "2026-11-17" });
    expect(resource?.state).toEqual({
      status: "ready",
      value: { title: "离散数学", courses: [], concepts: [] },
    });
  });

  it("库变了之后重新取数", async () => {
    mount("discrete-math");
    await waitFor(() => expect(resource?.state.status).toBe("ready"));
    const before = outlineCalls();
    emitVaultChanged();
    await waitFor(() => expect(outlineCalls()).toBeGreaterThan(before));
  });
});
