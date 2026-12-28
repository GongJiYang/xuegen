export function sessionFileChanged(previous: string | null, next: string | null): boolean {
  return previous !== null && previous !== next;
}
