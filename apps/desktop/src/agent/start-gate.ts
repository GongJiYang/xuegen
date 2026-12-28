export interface StartGate {
  open(): void;
  run(task: () => void): void;
}

export function createStartGate(): StartGate {
  let opened = false;
  let waiting: (() => void)[] = [];
  return {
    open: () => {
      if (opened) return;
      opened = true;
      const tasks = waiting;
      waiting = [];
      for (const task of tasks) task();
    },
    run: (task) => {
      if (opened) task();
      else waiting.push(task);
    },
  };
}
