import { useContext, useState, type ReactElement } from "react";
import { pyramidStrings } from "../../core/pyramid/strings.js";
import type { PyramidTree } from "../../core/pyramid/pyramid-tree.js";
import { usePyramid } from "../../core/pyramid/use-pyramid.js";
import { PyramidChart } from "./pyramid-chart.js";
import { PyramidDialog } from "./pyramid-dialog.js";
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

function usePyramidFocus(): {
  focus: string;
  expandDone: string[];
  pick: (key: string) => void;
} {
  const [focus, setFocus] = useState<string>("auto");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const pick = (key: string): void => {
    if (key.endsWith("-done")) {
      setExpanded((previous) => new Set(previous).add(key));
      return;
    }
    setFocus(key);
  };
  return { focus, expandDone: [...expanded], pick };
}

export function PyramidCard({
  subject,
}: {
  subject: { id: string; title: string };
}): ReactElement | null {
  const { focus, expandDone, pick } = usePyramidFocus();
  const [zoom, setZoom] = useState(false);
  const resource = usePyramid(subject.id, subject.title, { focus, expandDone });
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
        <button type="button" onClick={() => setZoom(true)}>
          {pyramidStrings.expand}
        </button>
      </header>
      {open && <PyramidChart fit tree={tree} onPick={pick} />}
      {zoom && <PyramidDialog subject={subject} onClose={() => setZoom(false)} />}
    </section>
  );
}

export function PyramidStudyBody({
  subject,
}: {
  subject: { id: string; title: string };
}): ReactElement {
  const { focus, expandDone, pick } = usePyramidFocus();
  const [zoom, setZoom] = useState(false);
  const tree = treeOf(usePyramid(subject.id, subject.title, { focus, expandDone }));
  return (
    <div className="bear-study-body">
      {tree === null ? (
        <p className="bear-study-empty">{pyramidStrings.title}</p>
      ) : (
        <>
          <div className="bear-pyr-bar">
            <button type="button" className="bear-pyr-zoom" onClick={() => setZoom(true)}>
              {pyramidStrings.expand}
            </button>
          </div>
          <PyramidChart fit tree={tree} onPick={pick} />
          {zoom && <PyramidDialog subject={subject} onClose={() => setZoom(false)} />}
        </>
      )}
    </div>
  );
}

export function PyramidSlot(): ReactElement | null {
  const subject = useContext(CourseSubjectContext);
  if (subject === null) return null;
  return <PyramidCard subject={subject} />;
}
