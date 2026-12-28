import { splitActionMarker, splitPreface } from "./action-marker.js";

export function sameAction(first: string, second: string): boolean {
  const left = splitActionMarker(splitPreface(first).preface ?? first);
  const right = splitActionMarker(splitPreface(second).preface ?? second);
  return left.action !== null && left.action === right.action && left.slug === right.slug;
}
