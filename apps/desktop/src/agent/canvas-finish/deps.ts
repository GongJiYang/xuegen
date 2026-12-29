import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { CanvasDoc } from "../../shared/canvas-doc.js";
import type { RunTokens } from "../run-log.js";

export interface RecordStatus {
  exists: boolean;
  pending: boolean;
}

export interface BackgroundSession {
  readonly sessionId: string;
  readonly model: { provider: string; id: string } | null | undefined;
  prompt(text: string): Promise<void>;
  abort(): Promise<void>;
  dispose(): void;
  subscribe(listener: (event: AgentSessionEvent) => void): () => void;
}

export interface BackgroundSessionInput {
  slug: string;
  record: string;
  lectureText: string;
}

export interface RunRecordInput {
  slug: string;
  started: number;
  sessionId?: string | undefined;
  model?: { provider: string; id: string } | null | undefined;
  calls: number;
  ok: boolean;
  error?: string | undefined;
  tokens?: RunTokens | undefined;
  tools?: Record<string, number> | undefined;
  toolErrors?: number | undefined;
  skills?: string[] | undefined;
  retries?: number | undefined;
}

export interface CanvasFinishDeps {
  home: string;
  repo: string;
  cwd: string;
  vault: string;
  readDoc(canvasId: string): CanvasDoc;
  recordStatus(slug: string, record: string): Promise<RecordStatus>;
  cleanupStaging(slug: string, options?: { includeCommitted?: boolean }): void;
  openSession(input: BackgroundSessionInput): Promise<BackgroundSession>;
  recordRun(input: RunRecordInput): void;
  now(): number;
  setTimer(ms: number, fn: () => void): () => void;
}
