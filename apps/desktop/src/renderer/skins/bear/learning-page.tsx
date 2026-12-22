import { useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { learningPreview } from "@shared/learning-flow/settings.js";
import { learningStrings } from "../../core/learning/strings.js";
import { learningGroups } from "../../core/learning/view.js";
import { useLearningControl } from "../../core/settings/learning-context.js";
import { LearningCommon } from "./learning-common.js";
import { LearningFlowMap } from "./learning-flow-map.js";

type LearningTab = "common" | "flow";

const TABS: readonly LearningTab[] = ["common", "flow"];

export function LearningPage(): ReactElement {
  const control = useLearningControl();
  const { settings, resetAll } = control;
  const [tab, setTab] = useState<LearningTab>("common");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const groups = learningGroups(settings);
  const changed = groups.some((group) => group.rows.some((row) => row.changed));
  const preview = learningPreview(settings);

  const selectTab = (next: LearningTab, focus: boolean): void => {
    setTab(next);
    if (focus) tabRefs.current[TABS.indexOf(next)]?.focus();
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const focused = (event.target as HTMLElement).dataset["tab"] as LearningTab | undefined;
    const index = TABS.indexOf(focused ?? tab);
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const next = TABS[(index + delta + TABS.length) % TABS.length];
    if (next !== undefined) selectTab(next, true);
  };

  const labelOf = (item: LearningTab): string =>
    item === "common" ? learningStrings.tabCommon : learningStrings.tabFlow;

  return (
    <div className="bear-sp bear-learning">
      <div className="bear-sp-inner">
        <header className="bear-sp-head">
          <b>{learningStrings.title}</b>
          <span className="bear-sp-sub">{learningStrings.subtitle}</span>
          <button
            type="button"
            className="bear-link bear-link--soft bear-link--md bear-learning-reset"
            disabled={!changed}
            onClick={resetAll}
          >
            {learningStrings.resetAll}
          </button>
        </header>
        <div
          className="bear-tabs bear-sp-tabs bear-learning-tabs"
          role="tablist"
          aria-label={learningStrings.title}
          onKeyDown={onTabKeyDown}
        >
          {TABS.map((item, index) => (
            <button
              key={item}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              className={"bear-tab" + (tab === item ? " is-on" : "")}
              role="tab"
              id={`bear-learning-tab-${item}`}
              aria-selected={tab === item}
              aria-controls={`bear-learning-panel-${item}`}
              data-tab={item}
              tabIndex={tab === item ? 0 : -1}
              onClick={() => selectTab(item, false)}
            >
              {labelOf(item)}
            </button>
          ))}
        </div>
        <div className="bear-learning-body">
          <div
            role="tabpanel"
            id={`bear-learning-panel-${tab}`}
            aria-labelledby={`bear-learning-tab-${tab}`}
          >
            {tab === "common" ? <LearningCommon /> : <LearningFlowMap />}
          </div>
          <section className="bear-card bear-card--fill bear-learning-say">
            <b>{learningStrings.sayTitle}</b>{" "}
            <span className="bear-learning-say-hint">{learningStrings.sayHint}</span>
            <pre>{preview ?? learningStrings.sayEmpty}</pre>
          </section>
        </div>
      </div>
    </div>
  );
}
