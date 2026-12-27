import { useEffect, useRef, useState, type ReactElement } from "react";
import { plainMath } from "@shared/math-text.js";
import type { MapCard, MindMapView } from "../../core/structure/mind-map.js";
import { InlineText } from "./inline-text.js";

interface Point {
  x: number;
  y: number;
}

interface Line {
  key: string;
  d: string;
}

interface Lines {
  edges: Line[];
  deps: Line[];
}

const NO_LINES: Lines = { edges: [], deps: [] };
const EDGE_CONTROL = 0.4;
const DEP_RISE = 36;
const COLUMN_KINDS = ["chapter", "section", "concept"] as const;

type ColumnKind = "root" | (typeof COLUMN_KINDS)[number];

function rightMiddle(rect: DOMRect, base: DOMRect): Point {
  return { x: rect.right - base.left, y: rect.top - base.top + rect.height / 2 };
}

function leftMiddle(rect: DOMRect, base: DOMRect): Point {
  return { x: rect.left - base.left, y: rect.top - base.top + rect.height / 2 };
}

function topMiddle(rect: DOMRect, base: DOMRect): Point {
  return { x: rect.left - base.left + rect.width / 2, y: rect.top - base.top };
}

function edgePath(from: Point, to: Point): string {
  const dx = (to.x - from.x) * EDGE_CONTROL;
  return `M${from.x},${from.y} C${from.x + dx},${from.y} ${to.x - dx},${to.y} ${to.x},${to.y}`;
}

function depPath(from: Point, to: Point): string {
  return `M${from.x},${from.y} C${from.x},${from.y - DEP_RISE} ${to.x},${to.y - DEP_RISE} ${to.x},${to.y}`;
}

function cardNodes(map: HTMLElement): Map<string, HTMLElement> {
  const nodes = new Map<string, HTMLElement>();
  for (const node of map.querySelectorAll<HTMLElement>("[data-mm-key]")) {
    const key = node.dataset.mmKey;
    if (key !== undefined) nodes.set(key, node);
  }
  return nodes;
}

function measure(map: HTMLElement, nodes: Map<string, HTMLElement>, view: MindMapView): Lines {
  const base = map.getBoundingClientRect();
  if (base.width === 0 || base.height === 0) return NO_LINES;
  const rectOf = (key: string): DOMRect | null => {
    const node = nodes.get(key);
    return node === undefined ? null : node.getBoundingClientRect();
  };
  const edges: Line[] = [];
  for (const edge of view.edges) {
    const parent = rectOf(edge.from);
    const child = rectOf(edge.to);
    if (parent === null || child === null) continue;
    edges.push({
      key: `${edge.from}-${edge.to}`,
      d: edgePath(rightMiddle(parent, base), leftMiddle(child, base)),
    });
  }
  const deps: Line[] = [];
  for (const dep of view.deps) {
    const from = rectOf(dep.from);
    const to = rectOf(dep.to);
    if (from === null || to === null) continue;
    deps.push({ key: `${dep.from}-${dep.to}`, d: depPath(topMiddle(from, base), topMiddle(to, base)) });
  }
  return { edges, deps };
}

function CardButton(props: { card: MapCard; onPick: () => void }): ReactElement {
  const { card } = props;
  return (
    <button
      type="button"
      className="bear-mm-card"
      data-mm-key={card.key}
      data-state={card.state}
      data-selected={card.selected ? "" : undefined}
      data-dim={card.dim ? "" : undefined}
      title={plainMath(card.label)}
      onClick={props.onPick}
    >
      <b>
        <InlineText text={card.label} />
      </b>
      {card.sub !== null && <small>{card.sub}</small>}
      {card.chips.length > 0 && (
        <span className="bear-mm-chips">
          {card.chips.map((chip) => (
            <span key={chip}>{chip}</span>
          ))}
        </span>
      )}
    </button>
  );
}

export function StructureMap(props: {
  view: MindMapView;
  onPick: (card: MapCard, column: number) => void;
}): ReactElement {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const [lines, setLines] = useState<Lines>(NO_LINES);
  const { view, onPick } = props;

  useEffect(() => {
    const map = mapRef.current;
    if (map === null) return;
    const nodes = cardNodes(map);
    const update = (): void => setLines(measure(map, nodes, view));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(map);
    for (const node of nodes.values()) observer.observe(node);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [view]);

  const column = (cards: MapCard[], index: number, kind: ColumnKind): ReactElement => (
    <div className="bear-mm-col" data-col={kind} key={`col-${index}`}>
      {cards.map((card) => (
        <CardButton key={card.key} card={card} onPick={() => onPick(card, index)} />
      ))}
    </div>
  );

  return (
    <div className="bear-mm" ref={mapRef}>
      <svg className="bear-mm-lines" aria-hidden="true">
        {lines.edges.map((line) => (
          <path key={line.key} d={line.d} />
        ))}
        {lines.deps.map((line) => (
          <path key={line.key} className="bear-mm-dep" d={line.d} />
        ))}
      </svg>
      {column([view.root], 0, "root")}
      {view.columns.map((cards, index) => column(cards, index + 1, COLUMN_KINDS[index] ?? "concept"))}
    </div>
  );
}
