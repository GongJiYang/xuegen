/**
 * Bear 加书草稿卡（设计稿 shelf-pacing-1130 ③ ④）：总控右栏对话后面的一张卡。
 *
 * 放得下 → 一句话总结 + 分段表 + 「加上以后每天合计」；放不下 → 几种排法让用户
 * 选一种。字全部来自 `core/shelf-draft/`，这里只画。「改一改…」不写字，只把
 * 光标放到对话框上，让用户自己说怎么改。
 */

import { useState } from "react";
import { RadioGroup } from "radix-ui";
import type { ShelfDraftOptionKind } from "@shared/shelf-draft.js";
import type { DraftCardView } from "../../core/shelf-draft/view.js";
import type { DraftsPanel } from "../../core/shelf-draft/panel.js";
import { shelfDraftStrings as s } from "../../core/shelf-draft/strings.js";

export function DraftCard({ card, panel }: { card: DraftCardView; panel: DraftsPanel }) {
  const [picked, setPicked] = useState<ShelfDraftOptionKind>(card.recommended);
  const [editing, setEditing] = useState(false);
  const busy = panel.busy === card.slug;
  const edit = (): void => {
    setEditing(true);
    document.querySelector<HTMLTextAreaElement>(".bear-cinput")?.focus();
  };
  return (
    <article className="bear-draft bear-card" aria-label={card.heading}>
      <p className="bear-draft-h" role="heading" aria-level={3}>
        {card.heading}
      </p>
      <p className="bear-draft-sum">{card.summary}</p>
      {card.why !== null && <p className="bear-draft-why bear-card bear-card--sm bear-card--fill">{card.why}</p>}
      {card.rows.length > 0 && (
        <table className="bear-draft-table">
          <thead>
            <tr>
              <th scope="col">{s.table.index}</th>
              <th scope="col">{s.table.title}</th>
              <th scope="col">{s.table.pages}</th>
              <th scope="col">{s.table.day}</th>
            </tr>
          </thead>
          <tbody>
            {card.rows.map((row) => (
              <tr key={row.index}>
                <td className="bear-draft-idx">{row.index}</td>
                <td>{row.title}</td>
                <td className="bear-draft-pg">{row.pages}</td>
                <td className="bear-draft-day">{row.day}</td>
              </tr>
            ))}
            {card.more !== null && (
              <tr>
                <td colSpan={4} className="bear-draft-more">
                  {card.more}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      {card.load !== null && <p className="bear-draft-meta">{card.load}</p>}
      {card.choices.length > 0 && (
        <RadioGroup.Root
          className="bear-draft-choices"
          value={picked}
          onValueChange={(value) => setPicked(value as ShelfDraftOptionKind)}
          aria-label={card.heading}
        >
          {card.choices.map((choice) => (
            <RadioGroup.Item key={choice.kind} value={choice.kind} className="bear-draft-choice bear-card bear-card--sm bear-card--pick">
              <span className="bear-draft-dot" aria-hidden="true" />
              <span className="bear-draft-choice-text">
                <b>{choice.title}</b>
                <small>{choice.line}</small>
              </span>
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      )}
      {card.problems.length > 0 && (
        <ul className="bear-draft-problems" role="alert">
          {card.problems.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <p className="bear-draft-meta">{card.note}</p>
      {panel.error !== null && panel.error.slug === card.slug && (
        <p className="bear-draft-err" role="alert">
          {panel.error.message}
        </p>
      )}
      {editing && <p className="bear-draft-meta">{s.editHint}</p>}
      <div className="bear-draft-acts">
        <button
          type="button"
          className="bear-btn bear-btn-primary"
          disabled={busy || card.problems.length > 0}
          onClick={() => panel.onAccept(card.slug, card.fits ? card.recommended : picked)}
        >
          {card.acceptLabel}
        </button>
        <button type="button" className="bear-btn bear-btn-secondary" onClick={edit}>
          {s.edit}
        </button>
        <button type="button" className="bear-link bear-link--md" disabled={busy} onClick={() => panel.onDrop(card.slug)}>
          {s.drop}
        </button>
      </div>
    </article>
  );
}
