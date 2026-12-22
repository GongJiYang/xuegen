import { Fragment, type ReactElement } from "react";
import { learningStrings } from "../../core/learning/strings.js";
import { learningGroups } from "../../core/learning/view.js";
import { useLearningControl } from "../../core/settings/learning-context.js";
import { LearningControl } from "./learning-control.js";

export function LearningCommon(): ReactElement {
  const control = useLearningControl();
  const groups = learningGroups(control.settings);

  return (
    <div className="bear-learning-common">
      {groups.map((group) => (
        <Fragment key={group.title}>
          <div className="bear-learning-group">{group.title}</div>
          {group.rows.map((row) => (
            <div key={row.key} className="bear-learning-row" data-learning-key={row.key}>
              <div className="bear-learning-row-text">
                <b>{row.title}</b>
                {row.note !== "" && <small>{row.note}</small>}
              </div>
              <div className="bear-learning-row-undo">
                {row.changed && (
                  <button
                    type="button"
                    className="bear-link bear-link--soft"
                    onClick={(event) => {
                      const rowElement = event.currentTarget.closest(".bear-learning-row");
                      rowElement
                        ?.querySelector<HTMLElement>(".bear-learning-row-ctl button:not(:disabled)")
                        ?.focus();
                      control.reset(row.key);
                    }}
                  >
                    {learningStrings.restore}
                  </button>
                )}
              </div>
              <div className="bear-learning-row-ctl">
                <LearningControl row={row} />
              </div>
            </div>
          ))}
        </Fragment>
      ))}
    </div>
  );
}
