/**
 * Bear 课程草稿卡（设计稿 plan-map-1208 ②）：总控对话末尾的一张卡。
 *
 * 四行表：科目、放在哪、课次、排期；三个去处选一个，主按钮跟着变。字全部来自
 * `core/plan-draft/`，这里只画。「改一下再说」不写字，只把光标放到对话框上。
 */

import { useState, type ReactElement } from "react";
import { RadioGroup } from "radix-ui";
import type { PlanDraftPlace } from "@shared/plan-draft.js";
import type { PlanDraftCardView } from "../../core/plan-draft/view.js";
import type { PlanDraftsPanel } from "../../core/plan-draft/panel.js";
import { planDraftStrings as s } from "../../core/plan-draft/strings.js";

export function PlanDraftCard({ card, panel }: { card: PlanDraftCardView; panel: PlanDraftsPanel }): ReactElement {
  const [place, setPlace] = useState(card.defaultPlace);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const busy = panel.busy === card.slug;
  const problems = card.problems(place);
  const edit = (): void => {
    setEditing(true);
    document.querySelector<HTMLTextAreaElement>(".bear-cinput")?.focus();
  };
  return (
    <article className="bear-draft bear-pd bear-card" aria-label={card.heading}>
      <p className="bear-draft-h" role="heading" aria-level={3}>
        {card.heading} <span className="bear-pd-unsaved">{s.unsaved}</span>
      </p>
      {card.broken !== null ? (
        <p className="bear-draft-err" role="alert">{card.broken}</p>
      ) : (
        <dl className="bear-pd-rows">
          <div className="bear-pd-row">
            <dt>{s.rowSubject}</dt>
            <dd>{card.subject}{card.subjectNote !== null && <span className="bear-pd-note"> · {card.subjectNote}</span>}<span className="bear-pd-why"> · {card.why}</span></dd>
          </div>
          <div className="bear-pd-row">
            <dt>{s.rowPlace}</dt>
            <dd>
              <RadioGroup.Root className="bear-draft-choices" value={place} onValueChange={(v) => setPlace(v as PlanDraftPlace)} aria-label={s.rowPlace}>
                {card.choices.map((c) => (
                  <RadioGroup.Item key={c.place} value={c.place} className="bear-draft-choice bear-card bear-card--sm bear-card--pick">
                    <span className="bear-draft-dot" aria-hidden="true" />
                    <span className="bear-draft-choice-text"><b>{c.title}</b><small>{c.line}</small></span>
                  </RadioGroup.Item>
                ))}
              </RadioGroup.Root>
            </dd>
          </div>
          <div className="bear-pd-row">
            <dt>{s.rowLessons}</dt>
            <dd>
              {card.lessons}
              <span className="bear-pd-bar" aria-hidden="true">{Array.from({ length: Math.min(card.lessonCount, 40) }, (_, i) => <i key={i} />)}</span>
              {open && (
                <ol className="bear-pd-lessons">
                  {card.lessonRows.map((r) => <li key={r.id}><b>{r.id}</b> {r.title} <span>{r.pages}</span></li>)}
                </ol>
              )}
            </dd>
            <button type="button" className="bear-link bear-link--md bear-pd-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? s.hideLessons : s.showLessons}</button>
          </div>
          <div className="bear-pd-row">
            <dt>{s.rowSchedule}</dt>
            <dd>{card.schedule(place)}</dd>
          </div>
        </dl>
      )}
      {problems.length > 0 && <ul className="bear-draft-problems" role="alert">{problems.map((l) => <li key={l}>{l}</li>)}</ul>}
      {panel.error !== null && panel.error.slug === card.slug && <p className="bear-draft-err" role="alert">{panel.error.message}</p>}
      {editing && <p className="bear-draft-meta">{s.editHint}</p>}
      <div className="bear-draft-acts">
        {card.broken === null && (
          <button type="button" className="bear-btn bear-btn-primary" disabled={busy || problems.length > 0} onClick={() => panel.onAccept(card.slug, place)}>
            {card.choices.find((c) => c.place === place)?.accept ?? ""}
          </button>
        )}
        {card.broken === null && <button type="button" className="bear-btn bear-btn-secondary" onClick={edit}>{s.edit}</button>}
        <button type="button" className="bear-link bear-link--md" disabled={busy} onClick={() => panel.onDrop(card.slug)}>{s.drop}</button>
      </div>
    </article>
  );
}
