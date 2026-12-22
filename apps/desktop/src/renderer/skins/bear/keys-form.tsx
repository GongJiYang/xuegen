import { useId, useState, type ReactElement } from "react";
import {
  SOURCE_PRESETS,
  type ProbeResult,
  type SourceDraft,
  type SourceRow,
} from "@shared/model-sources.js";
import { keysStrings } from "../../core/keys/strings.js";
import { useKeyForm } from "../../core/keys/use-key-form.js";
import { probeLine } from "../../core/keys/view.js";

export function KeysForm({
  row,
  onSave,
  onCancel,
}: {
  row: SourceRow | null;
  onSave(draft: SourceDraft, test: ProbeResult | null): Promise<boolean>;
  onCancel(): void;
}): ReactElement {
  const form = useKeyForm(row);
  const [saving, setSaving] = useState(false);
  const baseId = useId();
  const nameId = `${baseId}-name`;
  const urlId = `${baseId}-url`;
  const keyId = `${baseId}-key`;

  const submit = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    await onSave(form.draft(), form.probe);
    setSaving(false);
  };

  return (
    <div className="bear-keys-form bear-card" data-slot="keys-form">
      <div className="bear-keys-seg" role="radiogroup" aria-label="来源类型">
        {SOURCE_PRESETS.map((preset) => (
          <button
            key={preset.kind}
            type="button"
            role="radio"
            aria-checked={form.kind === preset.kind}
            onClick={() => form.setKind(preset.kind)}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <div className="bear-keys-fields">
        <label htmlFor={nameId}>{keysStrings.formName}</label>
        <input
          className="bear-input bear-keys-input"
          id={nameId}
          value={form.name}
          onChange={(event) => form.setName(event.target.value)}
        />
        <label htmlFor={urlId}>{keysStrings.formUrl}</label>
        <input
          className="bear-input bear-keys-input"
          id={urlId}
          placeholder={keysStrings.urlPlaceholder}
          value={form.baseUrl}
          onChange={(event) => form.setBaseUrl(event.target.value)}
        />
        <label htmlFor={keyId}>{keysStrings.formKey}</label>
        <input
          className="bear-input bear-keys-input"
          id={keyId}
          type="password"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          placeholder={form.editing ? keysStrings.keyPlaceholderKeep : keysStrings.keyPlaceholderNew}
          value={form.apiKey}
          onChange={(event) => form.setApiKey(event.target.value)}
        />
        <span />
        <div className="bear-keys-testrow">
          <button
            type="button"
            className="bear-btn bear-btn-secondary bear-btn--md bear-keys-btn"
            disabled={form.probing || form.baseUrl.trim() === ""}
            onClick={() => void form.test()}
          >
            {form.probing ? keysStrings.testing : keysStrings.test}
          </button>
          {form.probe !== null && (
            <span
              className="bear-keys-probe"
              data-tone={form.probe.state === "ok" ? "ok" : "bad"}
              role="status"
            >
              {probeLine(form.probe)}
            </span>
          )}
        </div>
        {form.options.length > 0 || form.probe !== null ? (
          <>
            <label>{keysStrings.formModels}</label>
            <div className="bear-keys-models">
              {form.options.map((id) => (
                <label className="bear-keys-model" key={id}>
                  <input
                    type="checkbox"
                    checked={form.checked.has(id)}
                    onChange={() => form.toggle(id)}
                  />
                  {id}
                </label>
              ))}
              <input
                className="bear-input bear-keys-input bear-keys-manual"
                placeholder={keysStrings.manualPlaceholder}
                value={form.manual}
                onChange={(event) => form.setManual(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    form.addManual();
                  }
                }}
              />
            </div>
          </>
        ) : null}
      </div>
      <div className="bear-keys-formfoot">
        <button
          type="button"
          className="bear-btn bear-btn-primary bear-btn--md bear-keys-btn"
          disabled={!form.canSave || saving}
          onClick={() => void submit()}
        >
          {keysStrings.save}
        </button>
        <button type="button" className="bear-btn bear-btn-secondary bear-btn--md bear-keys-btn" onClick={onCancel}>
          {keysStrings.cancel}
        </button>
        <span className="bear-muted">{keysStrings.saveNote}</span>
      </div>
      <p className="bear-keys-note">{keysStrings.saveFoot}</p>
    </div>
  );
}
