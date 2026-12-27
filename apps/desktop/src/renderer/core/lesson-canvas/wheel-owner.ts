export interface WheelOwnerMemory {
  owner: Element | null;
  time: number | null;
}

function scrolls(value: string): boolean {
  return value === "auto" || value === "scroll";
}

export function scrollOwner(
  target: Element,
  root: Element,
  deltaX: number,
  deltaY: number,
): Element | null {
  const horizontal = Math.abs(deltaX) > Math.abs(deltaY);
  let node: Element | null = target;
  while (node !== null && node !== root) {
    const style = getComputedStyle(node);
    const overflow = horizontal ? style.overflowX : style.overflowY;
    if (scrolls(overflow) || scrolls(style.overflow)) {
      const overflows = horizontal
        ? node.scrollWidth - node.clientWidth >= 2
        : node.scrollHeight - node.clientHeight >= 2;
      if (overflows) return node;
    }
    node = node.parentElement;
  }
  return null;
}

export type OwnerFinder = (
  target: Element,
  root: Element,
  deltaX: number,
  deltaY: number,
) => Element | null;

export function wheelOwner(
  memory: WheelOwnerMemory,
  target: Element,
  root: Element,
  deltaX: number,
  deltaY: number,
  timeStamp: number,
  findOwner: OwnerFinder = scrollOwner,
): Element | null {
  const same =
    memory.time !== null &&
    Math.abs(timeStamp - memory.time) < 160 &&
    (memory.owner === null || memory.owner.isConnected);
  memory.time = timeStamp;
  if (same) return memory.owner;
  memory.owner = findOwner(target, root, deltaX, deltaY);
  return memory.owner;
}
