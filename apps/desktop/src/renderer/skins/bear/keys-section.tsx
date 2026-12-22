import { useContext, useState, type ReactElement } from "react";
import type { ProbeResult, SourceDraft, SourceRow } from "@shared/model-sources.js";
import { keysStrings } from "../../core/keys/strings.js";
import { useKeySources } from "../../core/keys/use-key-sources.js";
import { presetOf, removePrompt, rowParts } from "../../core/keys/view.js";
import { ComposerModelContext } from "./composer-model.js";
import { KeysForm } from "./keys-form.js";

export function KeysSection(): ReactElement {
  const { overview, error, testingId, migrated, testRow, save, remove, migrate, setTavily } =
    useKeySources();
  const model = useContext(ComposerModelContext);
  const [formFor, setFormFor] = useState<"new" | string | null>(null);
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  const [tavilyOpen, setTavilyOpen] = useState(false);
  const [tavilyKey, setTavilyKey] = useState("");
  const [migrateHidden, setMigrateHidden] = useState(false);

  const onSave = async (draft: SourceDraft, probe: ProbeResult | null): Promise<boolean> => {
    const test = probe !== null && probe.state !== "untested" ? probe : undefined;
    const ok = await save(draft, test);
    if (ok) setFormFor(null);
    return ok;
  };

  const confirmRemove = async (
    row: SourceRow,
    prompt: ReturnType<typeof removePrompt>,
  ): Promise<void> => {
    if (prompt.switchTo !== null) model?.onSelect(prompt.switchTo.provider, prompt.switchTo.id);
    await remove(row.id);
    setConfirmFor(null);
  };

  const closeTavily = (): void => {
    setTavilyOpen(false);
    setTavilyKey("");
  };

  const submitTavily = async (): Promise<void> => {
    const value = tavilyKey.trim();
    if (value === "") return;
    const ok = await setTavily(value);
    if (ok) closeTavily();
  };

  const tavilyTail = overview?.tavilyTail ?? "";

  return (
    <section className="bear-keys" data-slot="keys" aria-label={keysStrings.title}>
      <div className="bear-keys-head">
        <b>{keysStrings.title}</b>
        <em>{keysStrings.sub}</em>
      </div>
      {overview !== null && !overview.available && (
        <p className="bear-keys-warn bear-card bear-card--sm bear-card--fill" role="status">
          {keysStrings.unavailable}
        </p>
      )}
      {overview !== null &&
        overview.available &&
        overview.plainCount > 0 &&
        !migrateHidden &&
        migrated === null && (
          <p className="bear-keys-banner bear-card bear-card--sm bear-card--fill">
            {keysStrings.migrateAsk(overview.plainCount)}
            <button type="button" className="bear-link" onClick={() => void migrate()}>
              {keysStrings.migrateYes}
            </button>
            <button
              type="button"
              className="bear-link bear-link--soft"
              onClick={() => setMigrateHidden(true)}
            >
              {keysStrings.migrateNo}
            </button>
          </p>
        )}
      {migrated !== null && migrated > 0 && (
        <p className="bear-keys-banner bear-card bear-card--sm bear-card--fill" role="status">
          {keysStrings.migrateDone(migrated)}
        </p>
      )}
      {error !== null && (
        <p className="bear-keys-warn bear-card bear-card--sm bear-card--fill" role="alert">
          {error}
        </p>
      )}
      {overview === null ? (
        <button type="button" className="bear-link bear-keys-add bear-link--md" disabled onClick={() => setFormFor("new")}>
          {keysStrings.add}
        </button>
      ) : (
        <>
          <ul className="bear-keys-list">
            {overview.sources.map((row) => {
              if (formFor === row.id) {
                return (
                  <li key={row.id}>
                    <KeysForm
                      row={row}
                      onSave={onSave}
                      onCancel={() => setFormFor(null)}
                    />
                  </li>
                );
              }
              const parts = rowParts(row);
              const prompt =
                confirmFor === row.id
                  ? removePrompt(row, model?.current ?? null, model?.models ?? [])
                  : null;
              return (
                <li className="bear-keys-row" data-test={row.test} key={row.id}>
                  <div className="bear-keys-name">
                    {row.name}
                    <i className="bear-keys-tag">{presetOf(row.kind).label}</i>
                  </div>
                  <div className="bear-keys-meta">
                    {parts.lead}
                    <span data-tone={parts.tone}>
                      {testingId === row.id ? keysStrings.testing : parts.state}
                    </span>
                    {parts.tail}
                  </div>
                  <div className="bear-keys-acts">
                    <button
                      type="button"
                      className="bear-link"
                      disabled={testingId !== null}
                      onClick={() => void testRow(row.id)}
                    >
                      {keysStrings.test}
                    </button>
                    <button
                      type="button"
                      className="bear-link"
                      onClick={() => setFormFor(row.id)}
                    >
                      {keysStrings.edit}
                    </button>
                    <button
                      type="button"
                      className="bear-link bear-link--soft"
                      onClick={() => setConfirmFor(row.id)}
                    >
                      {keysStrings.remove}
                    </button>
                  </div>
                  {prompt !== null && (
                    <p className="bear-keys-confirm" role="alert">
                      {prompt.text}
                      <button
                        type="button"
                        className="bear-btn bear-btn-primary bear-btn--md bear-keys-btn"
                        onClick={() => void confirmRemove(row, prompt)}
                      >
                        {prompt.yes}
                      </button>
                      <button
                        type="button"
                        className="bear-btn bear-btn-secondary bear-btn--md bear-keys-btn"
                        onClick={() => setConfirmFor(null)}
                      >
                        {keysStrings.cancel}
                      </button>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {formFor === "new" ? (
            <KeysForm row={null} onSave={onSave} onCancel={() => setFormFor(null)} />
          ) : (
            <button
              type="button"
              className="bear-link bear-keys-add bear-link--md"
              disabled={overview.available === false}
              onClick={() => setFormFor("new")}
            >
              {keysStrings.add}
            </button>
          )}

          <div className="bear-keys-head bear-keys-head-web">
            <b>{keysStrings.webTitle}</b>
            <em>{keysStrings.webSub}</em>
          </div>
          <ul className="bear-keys-list">
            <li className="bear-keys-row">
              <div className="bear-keys-name">
                {keysStrings.tavilyName}
                <i className="bear-keys-tag">{keysStrings.tavilyTag}</i>
              </div>
              <div className="bear-keys-meta">
                {tavilyTail !== "" ? (
                  keysStrings.tavilySet(tavilyTail)
                ) : (
                  <span data-tone="bad">{keysStrings.tavilyNone}</span>
                )}
              </div>
              <div className="bear-keys-acts">
                {tavilyTail === "" ? (
                  <button
                    type="button"
                    className="bear-link"
                    onClick={() => setTavilyOpen(true)}
                  >
                    {keysStrings.tavilyFill}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="bear-link"
                      onClick={() => setTavilyOpen(true)}
                    >
                      {keysStrings.edit}
                    </button>
                    <button
                      type="button"
                      className="bear-link bear-link--soft"
                      onClick={() => void setTavily(null)}
                    >
                      {keysStrings.remove}
                    </button>
                  </>
                )}
              </div>
              {tavilyOpen && (
                <div className="bear-keys-inline">
                  <input
                    className="bear-input bear-keys-input"
                    type="password"
                    autoComplete="off"
                    autoFocus
                    placeholder={keysStrings.keyPlaceholderNew}
                    value={tavilyKey}
                    onChange={(event) => setTavilyKey(event.target.value)}
                  />
                  <button
                    type="button"
                    className="bear-btn bear-btn-primary bear-btn--md bear-keys-btn"
                    disabled={tavilyKey.trim() === ""}
                    onClick={() => void submitTavily()}
                  >
                    {keysStrings.save}
                  </button>
                  <button
                    type="button"
                    className="bear-btn bear-btn-secondary bear-btn--md bear-keys-btn"
                    onClick={closeTavily}
                  >
                    {keysStrings.cancel}
                  </button>
                </div>
              )}
            </li>
            <li className="bear-keys-row">
              <div className="bear-keys-name">{keysStrings.freeName}</div>
              <div className="bear-keys-meta">
                <span data-tone="ok">{keysStrings.freeLine}</span>
              </div>
            </li>
          </ul>
          <p className="bear-keys-note">{keysStrings.footnote}</p>
        </>
      )}
    </section>
  );
}
