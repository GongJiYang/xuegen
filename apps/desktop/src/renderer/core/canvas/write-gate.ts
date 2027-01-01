type Flusher = () => Promise<void> | null;

const gates = new Map<string, Set<Flusher>>();

export function registerCanvasWriteGate(canvasId: string, flush: Flusher): () => void {
  let set = gates.get(canvasId);
  if (set === undefined) {
    set = new Set();
    gates.set(canvasId, set);
  }
  set.add(flush);
  return () => {
    const current = gates.get(canvasId);
    if (current === undefined) return;
    current.delete(flush);
    if (current.size === 0) gates.delete(canvasId);
  };
}

function flushAll(canvasId: string): Promise<void> | null {
  const set = gates.get(canvasId);
  if (set === undefined) return null;
  const pending: Promise<void>[] = [];
  for (const flush of [...set]) {
    const wait = flush();
    if (wait !== null) pending.push(wait);
  }
  if (pending.length === 0) return null;
  return Promise.all(pending).then(() => undefined);
}

export function sendAfterCanvasWrites(canvasId: string, send: () => void): void {
  const wait = flushAll(canvasId);
  if (wait === null) {
    send();
    return;
  }
  void wait.then(send);
}

export async function waitForCanvasWrites(canvasId: string): Promise<void> {
  const wait = flushAll(canvasId);
  if (wait !== null) await wait;
}
