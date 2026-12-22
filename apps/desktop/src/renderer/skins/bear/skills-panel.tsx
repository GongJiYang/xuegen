/**
 * Bear 技能 panel.
 *
 * Semantic HTML over the props: the install box with its fetch notice, then
 * 「已安装 · N」 and the skill list (toggle checkboxes for installed skills, 审核
 * buttons for pending), and the review dialog with enable/discard.
 */

import { createContext, useContext, useState } from "react";
import { Dialog as RadixDialog } from "radix-ui";
import type { SkillsPanelProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { skillLabel } from "../../core/board/skills-description.js";
import { CheckBlock } from "./check-block.js";
import { CardsPanel } from "./cards-panel.js";
import { routineStrings } from "../../core/board/routine-strings.js";
import { PrefsBlock } from "./prefs-block.js";
import { KeysSection } from "./keys-section.js";
import { LessonViewsBlock } from "./lesson-views-block.js";
import { ShellNavContext } from "./tiles-context.js";
import { learningStrings } from "../../core/learning/strings.js";
import { learningSummary } from "../../core/learning/view.js";
import { useLearning } from "../../core/settings/learning-context.js";

export const SkillsDialogContext = createContext(false);

export function SkillsPanel({
  skills,
  onToggle,
  onFetch,
  fetchNotice,
  review,
  onReview,
  onCloseReview,
  onEnableReviewed,
  onDiscardReviewed,
  studied,
  about,
  check,
  prefs,
  panels,
}: SkillsPanelProps) {
  const [url, setUrl] = useState("");
  const [showCards, setShowCards] = useState(false);
  const nav = useContext(ShellNavContext);
  const learning = useLearning();
  const inDialog = useContext(SkillsDialogContext);
  if (showCards && panels !== undefined) {
    return (
      <section data-slot="skills" aria-label={strings.tools.skills}>
        <p className="bear-sk-back">
          <button type="button" className="bear-link bear-link--md" onClick={() => setShowCards(false)}>
            {routineStrings.ankiBack}
          </button>
        </p>
        <CardsPanel {...panels.cards} tool="cards" />
      </section>
    );
  }
  return (
    <section data-slot="skills" aria-label={strings.tools.skills}>
      <KeysSection />
      {nav !== null && (
        <div className="bear-sk-learning">
          <b>{learningStrings.entry}</b>
          <span>{learningSummary(learning)}</span>
          {inDialog ? (
            <RadixDialog.Close asChild>
              <button
                type="button"
                className="bear-link bear-link--md"
                onClick={() => nav.openLearning?.()}
              >
                {learningStrings.open}
              </button>
            </RadixDialog.Close>
          ) : (
            <button
              type="button"
              className="bear-link bear-link--md"
              onClick={() => nav.openLearning?.()}
            >
              {learningStrings.open}
            </button>
          )}
        </div>
      )}
      {panels !== undefined && (
        <div className="bear-sk-anki">
          <b>{routineStrings.ankiTitle}</b>
          <span>{routineStrings.ankiHint}</span>
          <button type="button" className="bear-link bear-link--md" onClick={() => setShowCards(true)}>
            {routineStrings.ankiOpen}
          </button>
        </div>
      )}
      {studied !== undefined && (
        <ul className="bear-skill-list">
          <li>
            <label>
              <input
                type="checkbox"
                checked={studied.on}
                onChange={(event) => studied.onToggle(event.target.checked)}
              />
              <b>{strings.control.card.studiedSetting}</b>
            </label>
            <p className="bear-muted">{strings.control.card.studiedSettingHint}</p>
          </li>
        </ul>
      )}
      {about !== undefined && (
        <div className="bear-skill-about" data-slot="skills-about">
          <b>{strings.about.title}</b>
          {about.version !== "" && <span className="bear-muted">{about.version}</span>}
          <button type="button" className="bear-link" disabled={about.checking} onClick={about.onCheck}>
            {strings.about.check}
          </button>
          {about.line !== null && (
            <p className="bear-muted" role="status">
              {about.line}
            </p>
          )}
        </div>
      )}
      {check !== undefined && <CheckBlock check={check} />}
      {prefs !== undefined && <PrefsBlock prefs={prefs} />}
      <LessonViewsBlock />
      <div data-slot="skills-install">
        <h3>{strings.skills.installCaption}</h3>
        <p>
          <input
            aria-label={strings.skills.installCaption}
            placeholder={strings.skills.installPlaceholder}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
          <button
            type="button"
            className="bear-btn bear-btn-secondary"
            onClick={() => {
              if (url.trim()) onFetch(url.trim());
              setUrl("");
            }}
          >
            {strings.skills.fetch}
          </button>
        </p>
        {fetchNotice && <p role="status">{fetchNotice}</p>}
      </div>
      {skills.status === "loading" && <p className="bear-muted">{strings.today.loading}</p>}
      {skills.status === "error" && <p role="alert">{skills.message}</p>}
      {skills.status === "ready" &&
        (skills.value.length === 0 ? (
          <p className="bear-muted">{strings.skills.empty}</p>
        ) : (
          <>
            <h3>{strings.skills.installed(skills.value.length)}</h3>
            <ul className="bear-skill-list">
              {skills.value.map((skill) => {
                const label = skillLabel(skill.name, skill.description);
                return (
                  <li key={skill.name}>
                    {skill.source === "pending" ? (
                      <button type="button" onClick={() => onReview(skill.name)}>
                        {strings.skills.review} {label.title}
                      </button>
                    ) : (
                      <label>
                        <input
                          type="checkbox"
                          checked={skill.enabled}
                          onChange={(event) => onToggle(skill.name, event.target.checked)}
                        />
                        <b>{label.title}</b>
                      </label>
                    )}
                    <p className="bear-muted">{label.line}</p>
                    <details className="bear-muted">
                      <summary>{strings.skills.rawToggle}</summary>
                      <p>
                        /skill:{skill.name} · {skill.description} ·{" "}
                        {skill.source === "builtin"
                          ? strings.skills.sourceBuiltin
                          : skill.source === "personal"
                            ? strings.skills.sourcePersonal
                            : strings.skills.sourcePending}
                      </p>
                    </details>
                  </li>
                );
              })}
            </ul>
          </>
        ))}
      {review && (
        <div role="dialog" aria-label={strings.skills.review} data-slot="skill-review">
          {review.status === "loading" && <p className="bear-muted">{strings.today.loading}</p>}
          {review.status === "error" && <p role="alert">{review.message}</p>}
          {review.status === "ready" && (
            <>
              <h3>{strings.skills.reviewTitle(review.value.name)}</h3>
              <p>{strings.skills.reviewWarning}</p>
              <p className="bear-muted">
                {strings.skills.reviewSource}: {review.value.url} @ {review.value.commit.slice(0, 12)}
              </p>
              <ul>
                {review.value.files.map((file) => (
                  <li key={file.path}>
                    {file.path}
                    {file.executable ? ` (${strings.skills.reviewExecutable})` : ""}
                  </li>
                ))}
              </ul>
              {review.value.lint.errors.length + review.value.lint.warnings.length > 0 ? (
                <ul>
                  {[...review.value.lint.errors, ...review.value.lint.warnings].map((finding, index) => (
                    <li key={index}>{finding}</li>
                  ))}
                </ul>
              ) : (
                <p className="bear-muted">{strings.skills.reviewLintClean}</p>
              )}
              <details>
                <summary>{strings.skills.reviewSkillMd}</summary>
                <pre>{review.value.skillMd}</pre>
              </details>
              <p>
                <button type="button" onClick={() => onEnableReviewed(review.value.name)}>
                  {strings.skills.reviewEnable}
                </button>
                <button type="button" onClick={() => onDiscardReviewed(review.value.name)}>
                  {strings.skills.reviewDiscard}
                </button>
                <button type="button" onClick={onCloseReview}>
                  {strings.skills.reviewClose}
                </button>
              </p>
            </>
          )}
          {review.status !== "ready" && (
            <p>
              <button type="button" onClick={onCloseReview}>
                {strings.skills.reviewClose}
              </button>
            </p>
          )}
        </div>
      )}
      <p className="bear-muted">{strings.skills.footnote}</p>
    </section>
  );
}
