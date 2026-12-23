import { useEffect, useRef, useState, type JSX } from "react";
import { Dialog as RadixDialog } from "radix-ui";
import type { MaterialChoice, MaterialSource } from "@shared/material.js";
import * as client from "../../core/client.js";
import { canvasStrings } from "../../core/canvas/strings.js";

export interface MaterialPick {
  source: MaterialSource;
  title: string;
}

const GROUP_ORDER = ["book", "paper", "file"] as const;

function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function choiceKey(choice: MaterialChoice, index: number): string {
  return `${choice.kind}:${index}:${choice.title}`;
}

export function ShelfPickerDialog({
  open,
  onClose,
  onPlace,
}: {
  open: boolean;
  onClose: () => void;
  onPlace: (picks: MaterialPick[]) => void;
}): JSX.Element {
  const [choices, setChoices] = useState<MaterialChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set());
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void client
      .data({ kind: "material.choices" })
      .then((result) => {
        if (!alive) return;
        if (!result.ok) {
          setError(canvasStrings.shelfFailed(result.error));
          return;
        }
        setChoices(result.data);
      })
      .catch((reason: unknown) => {
        if (!alive) return;
        setError(canvasStrings.shelfFailed(reasonOf(reason)));
      });
    return () => {
      alive = false;
    };
  }, [open]);

  const needle = query.trim().toLowerCase();
  const filtered =
    choices === null
      ? []
      : choices
          .map((choice, index) => ({ choice, index }))
          .filter(({ choice }) => {
            if (needle === "") return true;
            return (
              choice.title.toLowerCase().includes(needle) ||
              choice.subtitle.toLowerCase().includes(needle)
            );
          });

  const toggle = (index: number): void => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const picks: MaterialPick[] = [];
  if (choices !== null) {
    for (const index of [...selected].sort((a, b) => a - b)) {
      const choice = choices[index];
      if (choice !== undefined && choice.missing !== true) {
        picks.push({ source: choice.source, title: choice.title });
      }
    }
  }

  const submit = (): void => {
    if (picks.length === 0) return;
    onPlace(picks);
    onClose();
  };

  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="bear-dlg-overlay" />
        <RadixDialog.Content
          className="bear-dlg bear-mat-dlg"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchRef.current?.focus();
          }}
        >
          <div className="bear-dlg-top">
            <RadixDialog.Title className="bear-dlg-title">{canvasStrings.shelfDialogTitle}</RadixDialog.Title>
            <button type="button" className="bear-link" onClick={onClose}>
              {canvasStrings.close}
            </button>
          </div>
          <input
            ref={searchRef}
            className="bear-input bear-mat-search"
            aria-label={canvasStrings.shelfSearch}
            placeholder={canvasStrings.shelfSearch}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {choices === null && error === null && (
            <p className="bear-mat-note">{canvasStrings.shelfLoading}</p>
          )}
          {error !== null && (
            <p className="bear-mat-error" role="status">
              {error}
            </p>
          )}
          {choices !== null && choices.length === 0 && (
            <p className="bear-mat-note">{canvasStrings.shelfEmpty}</p>
          )}
          {choices !== null && choices.length > 0 && filtered.length === 0 && (
            <p className="bear-mat-note">{canvasStrings.shelfNoMatch}</p>
          )}
          {filtered.length > 0 && (
            <div className="bear-mat-groups">
              {GROUP_ORDER.map((kind) => {
                const matches = filtered.filter((entry) => entry.choice.kind === kind);
                const rows = kind === "file" && needle === "" ? matches.slice(0, 10) : matches;
                if (rows.length === 0) return null;
                return (
                  <section key={kind} className="bear-mat-group-pick">
                    <h4 className="bear-mat-group-title">{canvasStrings.shelfGroups[kind]}</h4>
                    <ul className="bear-mat-choices">
                      {rows.map(({ choice, index }) => {
                        const checked = selected.has(index);
                        const missing = choice.missing === true;
                        const subtitle = [choice.subtitle, missing ? canvasStrings.shelfMissing : ""]
                          .filter((part) => part !== "")
                          .join(" · ");
                        return (
                          <li key={choiceKey(choice, index)}>
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={checked}
                              aria-label={choice.title}
                              data-state={checked ? "checked" : "unchecked"}
                              className="bear-mat-choice"
                              disabled={missing}
                              onClick={() => toggle(index)}
                            >
                              <span className={`bear-cc-box${checked ? " is-on" : ""}`} aria-hidden="true">
                                {checked ? "✓" : ""}
                              </span>
                              <span className="bear-mat-choice-text">
                                <b>{choice.title}</b>
                                <small>{subtitle}</small>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
          <div className="bear-mat-dlg-foot">
            <button
              type="button"
              className="bear-btn bear-btn-primary"
              disabled={picks.length === 0}
              onClick={submit}
            >
              {canvasStrings.shelfSubmit(picks.length)}
            </button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export function UrlDialog({
  open,
  onClose,
  onPlace,
}: {
  open: boolean;
  onClose: () => void;
  onPlace: (source: { url: string }) => Promise<{ ok: true } | { ok: false; error: string }>;
}): JSX.Element {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const submit = (): void => {
    if (busy) return;
    const value = url.trim();
    if (value === "") {
      setError(canvasStrings.urlEmpty);
      return;
    }
    setBusy(true);
    setError(null);
    void onPlace({ url: value })
      .then((reply) => {
        if (reply.ok) {
          onClose();
          return;
        }
        setError(reply.error);
      })
      .catch((reason: unknown) => {
        setError(reasonOf(reason));
      })
      .finally(() => setBusy(false));
  };

  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="bear-dlg-overlay" />
        <RadixDialog.Content
          className="bear-dlg bear-mat-dlg"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
        >
          <div className="bear-dlg-top">
            <RadixDialog.Title className="bear-dlg-title">{canvasStrings.urlDialogTitle}</RadixDialog.Title>
            <button type="button" className="bear-link" onClick={onClose}>
              {canvasStrings.close}
            </button>
          </div>
          <input
            ref={inputRef}
            className="bear-input bear-mat-url-input"
            placeholder={canvasStrings.urlPlaceholder}
            aria-label={canvasStrings.urlDialogTitle}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              submit();
            }}
          />
          {error !== null && (
            <p className="bear-mat-error" role="status">
              {error}
            </p>
          )}
          <div className="bear-mat-dlg-foot">
            <button
              type="button"
              className="bear-btn bear-btn-primary"
              disabled={busy || url.trim() === ""}
              onClick={submit}
            >
              {canvasStrings.urlSubmit}
            </button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
