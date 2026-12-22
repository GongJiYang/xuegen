import { useLessonView } from "../../core/lesson-views/context.js";
import { LESSON_VIEWS } from "../../core/lesson-views/registry.js";
import { lessonViewStrings } from "../../core/lesson-views/strings.js";

const CANVAS_LAYOUTS = LESSON_VIEWS.find((view) => view.id === "canvas")?.layouts ?? [];

export function LessonViewsBlock() {
  const lessonView = useLessonView();
  const { prefs, setView, setLayout, setEnabled } = lessonView;
  return (
    <section className="bear-lv" aria-labelledby="bear-lv-title">
      <h3 id="bear-lv-title">{lessonViewStrings.title}</h3>
      <p className="bear-lv-caption">{lessonViewStrings.caption}</p>
      <div role="radiogroup" aria-label={lessonViewStrings.title} className="bear-lv-list">
        {LESSON_VIEWS.map((view) => {
          const off = prefs.off.includes(view.id);
          return (
            <label className="bear-lv-item bear-card bear-card--sm bear-card--fill" data-off={off ? "" : undefined} key={view.id}>
              <input
                type="radio"
                name="bear-lv"
                checked={prefs.view === view.id}
                disabled={off}
                onChange={() => setView(view.id)}
              />
              <span className="bear-lv-name">
                {view.name}
                {prefs.view === view.id && <span className="bear-chip bear-chip--quiet bear-pill">{lessonViewStrings.default}</span>}
              </span>
              <span className="bear-lv-desc">{view.description}</span>
              {view.canDisable && (
                <label className="bear-lv-switch">
                  <input
                    type="checkbox"
                    checked={!off}
                    onChange={(event) => setEnabled(view.id, event.target.checked)}
                  />
                  {lessonViewStrings.enabled}
                </label>
              )}
            </label>
          );
        })}
      </div>
      {prefs.view === "canvas" && (
        <>
          <h4 className="bear-lv-sub">{lessonViewStrings.layoutTitle}</h4>
          <div role="radiogroup" aria-label={lessonViewStrings.layoutTitle} className="bear-lv-list">
            {CANVAS_LAYOUTS.map((layout) => (
              <label className="bear-lv-item bear-card bear-card--sm bear-card--fill" data-off={!layout.ready ? "" : undefined} key={layout.id}>
                <input
                  type="radio"
                  name="bear-lv-layout"
                  checked={prefs.layout === layout.id}
                  disabled={!layout.ready}
                  onChange={() => setLayout(layout.id)}
                />
                <span className="bear-lv-name">
                  {layout.name}
                  {!layout.ready && <span className="bear-lv-soon">{lessonViewStrings.notReady}</span>}
                </span>
                <span className="bear-lv-desc">{layout.description}</span>
              </label>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
