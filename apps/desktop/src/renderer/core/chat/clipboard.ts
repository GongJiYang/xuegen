export function copyText(text: string, onDone: () => void): Promise<void> {
  if (!navigator.clipboard) return Promise.resolve();
  return navigator.clipboard
    .writeText(text)
    .then(onDone)
    .catch(() => {});
}
