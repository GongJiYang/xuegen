import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import type { RelatedConcept } from "../../core/canvas/concept-view.js";
import { placeRelatedMenu, type MenuBox } from "../../core/canvas/related-menu-place.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";

export function CanvasRelatedMenu({
  items,
  onGo,
}: {
  items: readonly RelatedConcept[];
  onGo: (nodeId: string) => void;
}): JSX.Element | null {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (trigger === null || menu === null) return;
    const update = (): void => {
      const triggerRect = trigger.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const canvasElement = trigger.closest(".bear-canvas");
      const canvasRect =
        canvasElement instanceof HTMLElement
          ? canvasElement.getBoundingClientRect()
          : {
              left: 0,
              top: 0,
              right: window.innerWidth,
              bottom: window.innerHeight,
            };
      const canvasBox: MenuBox = {
        left: canvasRect.left,
        top: canvasRect.top,
        right: canvasRect.right,
        bottom: canvasRect.bottom,
      };
      const triggerBox: MenuBox = {
        left: triggerRect.left,
        top: triggerRect.top,
        right: triggerRect.right,
        bottom: triggerRect.bottom,
      };
      setPosition(
        placeRelatedMenu({
          trigger: triggerBox,
          menu: {
            w: menuRect.width || menu.offsetWidth || 200,
            h: menuRect.height || menu.offsetHeight,
          },
          canvas: canvasBox,
        }),
      );
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (target instanceof Node && rootRef.current?.contains(target) === true) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[active]?.focus();
  }, [active, open]);

  const close = (): void => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const choose = (item: RelatedConcept): void => {
    setOpen(false);
    onGo(item.id);
  };

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((value) => (value + 1) % items.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((value) => (value - 1 + items.length) % items.length);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      const item = items[active];
      if (item === undefined) return;
      event.preventDefault();
      choose(item);
    }
  };

  if (items.length === 0) return null;
  const menuStyle: CSSProperties = {
    position: "fixed",
    left: position?.left ?? 0,
    top: position?.top ?? 0,
    visibility: position === null ? "hidden" : undefined,
  };

  return (
    <div className="bear-related-wrap" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="bear-link bear-canvas-ask-rel"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setActive(0);
          setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            close();
            return;
          }
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          setActive(0);
          setOpen(true);
        }}
      >
        {conceptStrings.related(items.length)}
      </button>
      {open && (
        <div
          ref={menuRef}
          className="bear-menu bear-related-menu"
          role="menu"
          aria-label={conceptStrings.relatedMenuLabel}
          style={menuStyle}
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item, index) => (
            <button
              key={item.id}
              ref={(element) => {
                itemRefs.current[index] = element;
              }}
              type="button"
              role="menuitem"
              className="bear-menu-item"
              data-selected={index === active ? "true" : undefined}
              tabIndex={index === active ? 0 : -1}
              onClick={() => choose(item)}
              onMouseEnter={() => setActive(index)}
            >
              {item.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
