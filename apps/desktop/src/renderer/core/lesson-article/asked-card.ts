import { useEffect } from "react";

export interface PublishedAskedCard {
  cardN: number;
}

let snapshot: PublishedAskedCard | null = null;

export function publishAskedCardN(cardN: number): PublishedAskedCard {
  if (snapshot !== null && snapshot.cardN === cardN) return snapshot;
  const next = { cardN };
  snapshot = next;
  return next;
}

export function clearAskedCardN(published: PublishedAskedCard): void {
  if (snapshot !== published) return;
  snapshot = null;
}

export function readAskedCardN(): number | null {
  return snapshot?.cardN ?? null;
}

export function usePublishAskedCardN(cardN: number | null): void {
  useEffect(() => {
    if (cardN === null) return;
    const published = publishAskedCardN(cardN);
    return () => {
      clearAskedCardN(published);
    };
  }, [cardN]);
}
