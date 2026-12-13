import { useContext, useState, type ReactElement } from "react";
import { pyramidStrings } from "../../core/pyramid/strings.js";
import type { PyramidTree } from "../../core/pyramid/pyramid-tree.js";
import { usePyramid } from "../../core/pyramid/use-pyramid.js";
import { PyramidChart } from "./pyramid-chart.js";
import { StudyTabSwitchContext } from "./study-slot.js";
import { CourseSubjectContext } from "./tiles-context.js";

const OPEN_KEY = "xg.pyramid.open";

function readOpen(): boolean {
  try {
    return window.localStorage.getItem(OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

function writeOpen(open: boolean): void {
  try {
    window.localStorage.setItem(OPEN_KEY, open ? "1" : "0");
  } catch {
    return;
  }
}

function treeOf(resource: ReturnType<typeof usePyramid>): PyramidTree | null {
  return resource.state.status === "ready" ? resource.state.value : null;
}

export function PyramidCard({
  subject,
  onExpand,
}: {
  subject: { id: string; title: string };
  onExpand: () => void;
}): ReactElement | null {
  const resource = usePyramid(subject.id, subject.title);
  const [open, setOpen] = useState(readOpen);
  const tree = treeOf(resource);
  if (tree === null) return null;
  const toggle = (): void => {
    writeOpen(!open);
    setOpen(!open);
  };
  return (
    <section className="bear-pyr-card" data-open={open ? "" : undefined}>
      <header>
        <span>{tree.summary}</span>
        <button type="button" onClick={toggle}>
          {open ? pyramidStrings.collapse : pyramidStrings.open}
        </button>
        <button type="button" onClick={onExpand}>
          {pyramidStrings.expand}
        </button>
      </header>
      {open && <PyramidChart tree={tree} />}
    </section>
  );
}

export function PyramidStudyBody({
  subject,
}: {
  subject: { id: string; title: string };
}): ReactElement {
  const tree = treeOf(usePyramid(subject.id, subject.title));
  return (
    <div className="bear-study-body">
      {tree === null ? (
        <p className="bear-study-empty">{pyramidStrings.title}</p>
      ) : (
        <PyramidChart tree={tree} />
      )}
    </div>
  );
}

export function PyramidSlot(): ReactElement | null {
  const subject = useContext(CourseSubjectContext);
  const study = useContext(StudyTabSwitchContext);
  if (subject === null || study === null) return null;
  return <PyramidCard subject={subject} onExpand={() => study.open("structure")} />;
}
