import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Roots } from "../guard/vault-paths.js";
import { createSandboxRunner } from "./runner.js";

const { initialize, reset, wrapWithSandbox } = vi.hoisted(() => ({
  initialize: vi.fn(async () => undefined),
  reset: vi.fn(async () => undefined),
  wrapWithSandbox: vi.fn(async (command: string) => command),
}));

vi.mock("@anthropic-ai/sandbox-runtime", () => ({
  SandboxManager: {
    initialize,
    wrapWithSandbox,
    annotateStderrWithSandboxFailures: (_commandId: string, stderr: string) => stderr,
    reset,
  },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const roots: Roots = { vault: "/v/vault", workspace: "/v/workspace", home: "/v/home", repo: "/v/repo" };

describe("createSandboxRunner lifecycle", () => {
  it("only resets the shared sandbox when the last runner closes", async () => {
    const first = await createSandboxRunner(roots, (path) => path);
    const second = await createSandboxRunner(roots, (path) => path);
    try {
      await second.reset();
      expect(reset).not.toHaveBeenCalled();
      await second.reset();
      expect(reset).not.toHaveBeenCalled();
      await first.reset();
      expect(reset).toHaveBeenCalledTimes(1);
      await first.reset();
      expect(reset).toHaveBeenCalledTimes(1);
    } finally {
      await first.reset();
      await second.reset();
    }
  });

  it("shares one initialization across concurrent runners and re-initializes after the last closes", async () => {
    if (process.platform !== "darwin") return;
    const dir = mkdtempSync(join(tmpdir(), "xuegen-runner-life-"));
    for (const name of Object.keys(process.env)) {
      if (/(API_KEY|_TOKEN|_SECRET|SECRET_KEY|PASSWORD|ACCESS_KEY)$/i.test(name)) vi.stubEnv(name, "");
    }
    vi.stubEnv("CLAUDE_CODE_TMPDIR", dir);
    const first = await createSandboxRunner(roots, (path) => path);
    const second = await createSandboxRunner(roots, (path) => path);
    try {
      await first.wrap("echo a", "c1", { kind: "free" });
      await second.wrap("echo b", "c2", { kind: "course", slug: "epp" });
      expect(initialize).toHaveBeenCalledTimes(1);
      expect(wrapWithSandbox).toHaveBeenCalledTimes(2);
      await second.reset();
      expect(reset).not.toHaveBeenCalled();
      await first.wrap("echo c", "c3", { kind: "free" });
      expect(initialize).toHaveBeenCalledTimes(1);
      await first.reset();
      expect(reset).toHaveBeenCalledTimes(1);
      const third = await createSandboxRunner(roots, (path) => path);
      try {
        await third.wrap("echo d", "c4", { kind: "free" });
        expect(initialize).toHaveBeenCalledTimes(2);
      } finally {
        await third.reset();
      }
      expect(reset).toHaveBeenCalledTimes(2);
    } finally {
      await first.reset();
      await second.reset();
    }
    rmSync(dir, { recursive: true, force: true });
  });
});
