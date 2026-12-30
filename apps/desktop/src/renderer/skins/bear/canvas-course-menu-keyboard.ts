import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

export function useCourseMenuFocus() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const first = contentRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    first?.focus();
  }, [open]);
  const close = (): void => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  const moveFocus = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") {
      return;
    }
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
    );
    if (buttons.length === 0) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Home") {
      buttons[0]?.focus();
      return;
    }
    if (event.key === "End") {
      buttons[buttons.length - 1]?.focus();
      return;
    }
    if (event.key === "ArrowDown") {
      buttons[current < 0 ? 0 : (current + 1) % buttons.length]?.focus();
      return;
    }
    buttons[current < 0 ? buttons.length - 1 : (current - 1 + buttons.length) % buttons.length]?.focus();
  };
  return { open, setOpen, triggerRef, contentRef, close, moveFocus };
}
