import { useEffect, useRef, type ReactElement } from "react";

export function SidebarNameInput({
  value,
  label,
  placeholder,
  readOnly = false,
  blurMode = "commit",
  onChange,
  onCommit,
  onCancel,
}: {
  value: string;
  label: string;
  placeholder?: string | undefined;
  readOnly?: boolean | undefined;
  blurMode?: "commit" | "cancel-empty" | undefined;
  onChange(value: string): void;
  onCommit(): boolean | void;
  onCancel(): void;
}): ReactElement {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    const input = inputRef.current;
    if (input === null) return;
    input.focus();
    input.select();
  }, []);

  const commit = (): void => {
    if (doneRef.current) return;
    const result = onCommit();
    if (result !== false) doneRef.current = true;
  };

  const cancel = (): void => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCancel();
  };

  return (
    <input
      ref={inputRef}
      className="bear-side-name-input"
      aria-label={label}
      placeholder={placeholder}
      value={value}
      autoFocus
      readOnly={readOnly}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
      }}
      onBlur={() => {
        if (doneRef.current) return;
        if (blurMode === "cancel-empty") {
          if (value.trim() === "") cancel();
          return;
        }
        commit();
      }}
    />
  );
}
