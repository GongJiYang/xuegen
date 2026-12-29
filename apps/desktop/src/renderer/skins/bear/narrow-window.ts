import { useEffect, useState } from "react";

const NARROW_QUERY = "(max-width: 1099px)";

export function useNarrowWindow(): boolean {
  const [narrow, setNarrow] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia(NARROW_QUERY)?.matches === true,
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(NARROW_QUERY);
    if (media === undefined || media === null) return;
    const onChange = (event: MediaQueryListEvent): void => setNarrow(event.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return narrow;
}
