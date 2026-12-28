import { useState, type ReactElement } from "react";
import { keysStrings } from "../../core/keys/strings.js";

export interface KeysWebRowProps {
  name: string;
  tag: string;
  tail: string;
  none: string;
  setLine: (tail: string) => string;
  fill: string;
  onSave: (apiKey: string) => Promise<boolean>;
  onRemove: () => Promise<boolean>;
  dataKeys?: string | undefined;
}

export function KeysWebRow(props: KeysWebRowProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");

  const close = (): void => {
    setOpen(false);
    setKey("");
  };

  const submit = async (): Promise<void> => {
    const value = key.trim();
    if (value === "") return;
    const ok = await props.onSave(value);
    if (ok) close();
  };

  return (
    <li className="bear-keys-row" data-keys-row={props.dataKeys}>
      <div className="bear-keys-name">
        {props.name}
        <i className="bear-keys-tag">{props.tag}</i>
      </div>
      <div className="bear-keys-meta">
        {props.tail !== "" ? (
          props.setLine(props.tail)
        ) : (
          <span data-tone="bad">{props.none}</span>
        )}
      </div>
      <div className="bear-keys-acts">
        {props.tail === "" ? (
          <button type="button" className="bear-link" onClick={() => setOpen(true)}>
            {props.fill}
          </button>
        ) : (
          <>
            <button type="button" className="bear-link" onClick={() => setOpen(true)}>
              {keysStrings.edit}
            </button>
            <button
              type="button"
              className="bear-link bear-link--soft"
              onClick={() => void props.onRemove()}
            >
              {keysStrings.remove}
            </button>
          </>
        )}
      </div>
      {open && (
        <div className="bear-keys-inline">
          <input
            className="bear-input bear-keys-input"
            type="password"
            autoComplete="off"
            autoFocus
            placeholder={keysStrings.keyPlaceholderNew}
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
          <button
            type="button"
            className="bear-btn bear-btn-primary bear-btn--md bear-keys-btn"
            disabled={key.trim() === ""}
            onClick={() => void submit()}
          >
            {keysStrings.save}
          </button>
          <button
            type="button"
            className="bear-btn bear-btn-secondary bear-btn--md bear-keys-btn"
            onClick={close}
          >
            {keysStrings.cancel}
          </button>
        </div>
      )}
    </li>
  );
}
