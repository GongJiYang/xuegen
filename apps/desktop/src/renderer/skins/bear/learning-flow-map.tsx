import { useState, type ReactElement } from "react";
import { LEARNING_FLOW } from "@shared/learning-flow/flow.js";
import { learningStrings } from "../../core/learning/strings.js";
import { flowLanes, learningGroups, type FlowCell, type LearningRow } from "../../core/learning/view.js";
import { useLearningControl } from "../../core/settings/learning-context.js";
import { LearningControl } from "./learning-control.js";

function cellSuffix(cell: FlowCell): string {
  if (cell.off) return learningStrings.offSuffix;
  if (cell.optionKeys.length > 0) return learningStrings.adjustableSuffix;
  return "";
}

export function LearningFlowMap(): ReactElement {
  const control = useLearningControl();
  const lanes = flowLanes(control.settings);
  const [selected, setSelected] = useState("open");
  const cells = lanes.flatMap((lane) => lane.cells);
  const active = cells.find((cell) => cell.id === selected) ?? cells[0];
  const step = active === undefined ? undefined : LEARNING_FLOW.steps.find((item) => item.id === active.id);
  const rows = learningGroups(control.settings).flatMap((group) => group.rows);
  const rowOf = (key: string): LearningRow | undefined => rows.find((row) => row.key === key);

  return (
    <div className="bear-learning-flow">
      <p className="bear-learning-legend">
        <span>{learningStrings.legend.skill}</span>
        <span>{learningStrings.legend.script}</span>
        <span>{learningStrings.legend.call}</span>
        <span>
          <i className="bear-learning-dot" />
          {learningStrings.legend.changed}
        </span>
      </p>
      <div className="bear-learning-cols">
        <div className="bear-learning-lanes">
          {lanes.map((lane) => (
            <section key={lane.lane} className="bear-learning-lane">
              <h3>{lane.lane}</h3>
              <div className="bear-learning-cells">
                {lane.cells.map((cell) => (
                  <button
                    key={cell.id}
                    type="button"
                    className="bear-card bear-card--sm bear-card--pick bear-learning-cell"
                    aria-pressed={active?.id === cell.id}
                    data-off={cell.off ? "" : undefined}
                    onClick={() => setSelected(cell.id)}
                  >
                    <span className="bear-learning-cell-state">
                      <b>{cell.name}</b>
                      {cell.changed && (
                        <i className="bear-learning-dot" title={learningStrings.changedTitle} />
                      )}
                    </span>
                    <small>
                      {cell.byName}
                      {cellSuffix(cell)}
                    </small>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
        <aside className="bear-card-lg bear-learning-det">
          {active !== undefined && step !== undefined && (
            <>
              <h3>{active.name}</h3>
              <p>{step.what}</p>
              <dl>
                <dt>{learningStrings.detailBy}</dt>
                <dd>{LEARNING_FLOW.by[step.by].note}</dd>
                <dt>{learningStrings.detailWhen}</dt>
                <dd>{step.trigger}</dd>
              </dl>
              {active.optionKeys.length > 0 ? (
                <div className="bear-learning-det-ctl">
                  {active.optionKeys.map((key) => {
                    const row = rowOf(key);
                    if (row === undefined) return null;
                    return (
                      <div
                        key={row.key}
                        className={"bear-learning-det-row" + (row.kind === "choice" ? " is-seg" : "")}
                      >
                        <span>{row.title}</span>
                        <LearningControl row={row} />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="bear-learning-det-none">{learningStrings.detailNone}</p>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
