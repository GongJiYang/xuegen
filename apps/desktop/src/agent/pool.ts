export interface PoolSession {
  readonly sessionId: string;
  readonly sessionFile: string | undefined;
  readonly isStreaming: boolean;
  dispose(): void;
}

export const MAX_STREAMING = 4;

export class SessionPool<E extends { session: PoolSession }> {
  private entries: E[] = [];
  private current: E | null = null;

  get active(): E | null {
    return this.current;
  }

  get(sessionId: string): E | undefined {
    return this.entries.find((entry) => entry.session.sessionId === sessionId);
  }

  findByFile(file: string): E | undefined {
    return this.entries.find((entry) => entry.session.sessionFile === file);
  }

  activate(entry: E): void {
    const previous = this.current;
    if (!this.entries.includes(entry)) this.entries.push(entry);
    this.current = entry;
    if (previous !== null && previous !== entry && !previous.session.isStreaming) this.drop(previous);
  }

  settle(sessionId: string): boolean {
    const entry = this.get(sessionId);
    if (entry === undefined || entry === this.current) return false;
    this.drop(entry);
    return true;
  }

  streamingFiles(): string[] {
    return this.entries
      .filter((entry) => entry.session.isStreaming)
      .map((entry) => entry.session.sessionFile)
      .filter((file): file is string => file !== undefined);
  }

  canStartAnother(target: string): boolean {
    const entry = this.get(target);
    if (entry !== undefined && entry.session.isStreaming) return true;
    return this.entries.filter((item) => item.session.isStreaming).length < MAX_STREAMING;
  }

  disposeAll(): void {
    for (const entry of this.entries) entry.session.dispose();
    this.entries = [];
    this.current = null;
  }

  private drop(entry: E): void {
    entry.session.dispose();
    this.entries = this.entries.filter((item) => item !== entry);
  }
}
