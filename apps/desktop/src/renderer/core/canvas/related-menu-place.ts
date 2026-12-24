export interface MenuBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface MenuSize {
  w: number;
  h: number;
}

export function placeRelatedMenu({
  trigger,
  menu,
  canvas,
  gap = 6,
  margin = 8,
}: {
  trigger: MenuBox;
  menu: MenuSize;
  canvas: MenuBox;
  gap?: number;
  margin?: number;
}): { left: number; top: number } {
  const minLeft = canvas.left + margin;
  const maxLeft = Math.max(minLeft, canvas.right - margin - menu.w);
  const left = Math.min(Math.max(trigger.left, minLeft), maxLeft);
  const minTop = canvas.top + margin;
  const maxTop = Math.max(minTop, canvas.bottom - margin - menu.h);
  const below = trigger.bottom + gap;
  const above = trigger.top - gap - menu.h;
  if (below <= maxTop) return { left, top: Math.max(minTop, below) };
  if (above >= minTop) return { left, top: above };
  return { left, top: Math.min(Math.max(below, minTop), maxTop) };
}
