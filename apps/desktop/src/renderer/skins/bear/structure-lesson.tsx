import { useContext, useState, type ReactElement } from "react";
import type { SubjectStructure } from "@shared/subject-structure.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { conceptDetail } from "../../core/structure/detail.js";
import { lessonView } from "../../core/structure/lesson.js";
import { mindMapView, type MapCard } from "../../core/structure/mind-map.js";
import { structureStrings } from "../../core/structure/strings.js";
import { useStructure } from "../../core/structure/use-structure.js";
import { StructureDetail } from "./structure-detail.js";
import { CourseLessonContext } from "./tiles-context.js";
import { InlineText } from "./inline-text.js";

function Card(props: { card: MapCard; sub: string | null }): ReactElement {
  const { card } = props;
  return (
    <div className="bear-mm-card" data-state={card.state}>
      <b>
        <InlineText text={card.label} />
      </b>
      {props.sub !== null && <small>{props.sub}</small>}
      {card.chips.length > 0 && (
        <span className="bear-mm-chips">
          {card.chips.map((chip) => (
            <span key={chip}>{chip}</span>
          ))}
        </span>
      )}
    </div>
  );
}

function NowCards({ cards }: { cards: MapCard[] }): ReactElement {
  return (
    <section className="bear-sl-now">
      {cards.map((card) => (
        <Card
          key={card.key}
          card={card}
          sub={card.label === structureStrings.planned ? null : structureStrings.planned}
        />
      ))}
    </section>
  );
}

function FocusCards({ data }: { data: SubjectStructure }): ReactElement {
  const view = mindMapView(data, { focusSection: null, filter: "all", showDeps: false });
  const cards = [...(view.columns[1] ?? []), ...(view.columns[2] ?? [])].filter(
    (card) => card.label !== structureStrings.planned,
  );
  if (cards.length === 0) return <p className="bear-study-empty">{structureStrings.empty}</p>;
  return (
    <section className="bear-sl-now">
      {cards.map((card) => (
        <Card key={card.key} card={card} sub={card.sub} />
      ))}
    </section>
  );
}

export function StructureLesson({
  subject,
}: {
  subject: { id: string; title: string };
}): ReactElement | null {
  const lesson = useContext(CourseLessonContext);
  const resource = useStructure(subject.id, lesson);
  const [open, setOpen] = useState<string | null>(null);
  if (resource.state.status === "loading") return null;
  if (resource.state.status === "error") {
    return (
      <div className="bear-study-body">
        <p className="bear-study-empty">{subjectStrings.failed}</p>
      </div>
    );
  }
  const data = resource.state.value;
  const view = lessonView(data);
  const detail = open === null ? null : conceptDetail(data, open);
  const toggle = (path: string): void => setOpen((current) => (current === path ? null : path));
  return (
    <div className="bear-study-body">
      {view === null ? (
        <FocusCards data={data} />
      ) : (
        <>
          <NowCards cards={view.sections} />
          {view.prereq.length > 0 && (
            <section className="bear-sl-pre">
              <h3 className="bear-sl-head">{structureStrings.prereqTitle}</h3>
              <ul className="bear-sl-list">
                {view.prereq.map((item) => (
                  <li key={item.path}>
                    <button
                      type="button"
                      className="bear-sl-row"
                      aria-expanded={open === item.path}
                      onClick={() => toggle(item.path)}
                    >
                      <span className="bear-sl-title">
                        <InlineText text={item.title} />
                      </span>
                      <span className="bear-sl-learned">{item.learned}</span>
                    </button>
                    {open === item.path && detail !== null && (
                      <div className="bear-sl-detail">
                        <StructureDetail detail={detail} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
