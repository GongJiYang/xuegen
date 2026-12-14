import { useEffect, useRef, useState, type ReactElement } from "react";
import rough from "roughjs";
import {
  LEVEL_Y,
  layoutPyramid,
  type LaidEdge,
  type LaidNode,
} from "../../core/pyramid/pyramid-layout.js";
import { pyramidStrings } from "../../core/pyramid/strings.js";
import type { PyramidTree } from "../../core/pyramid/pyramid-tree.js";

const FONT_FAMILY = '"Xiaolai", "LXGW WenKai", "Kaiti SC", STKaiti, cursive';
const STROKE = "#000";
const FILL = "#000";
const LEVEL_LABEL_X = 14;
const LEVEL_LABEL_DROP = 19;
const TAG_GAP = 12;
const TEXT_DROP = 5;
const OPEN_DROP = 14;

const generator = rough.generator();

let measureContext: CanvasRenderingContext2D | null | undefined;

function measureCanvas(): CanvasRenderingContext2D | null {
  if (measureContext !== undefined) return measureContext;
  try {
    measureContext = document.createElement("canvas").getContext("2d");
  } catch {
    measureContext = null;
  }
  return measureContext;
}

function fontSizeOf(level: number): number {
  return level === 0 ? 15 : level === 3 ? 12 : 13;
}

function fontFor(level: number): string {
  return `${fontSizeOf(level)}px ${FONT_FAMILY}`;
}

function measure(label: string, level: number): number {
  const canvas = measureCanvas();
  if (canvas === null) return label.length * 13;
  canvas.font = fontFor(level);
  return canvas.measureText(label).width;
}

function seedOf(key: string): number {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) % 2_147_483_647;
  }
  return hash + 1;
}

function roundedRect(x: number, y: number, w: number, h: number): string {
  const r = h / 2;
  return [
    `M${x + r} ${y}`,
    `H${x + w - r}`,
    `A${r} ${r} 0 0 1 ${x + w} ${y + r}`,
    `V${y + h - r}`,
    `A${r} ${r} 0 0 1 ${x + w - r} ${y + h}`,
    `H${x + r}`,
    `A${r} ${r} 0 0 1 ${x} ${y + h - r}`,
    `V${y + r}`,
    `A${r} ${r} 0 0 1 ${x + r} ${y}`,
    "Z",
  ].join(" ");
}

function NodeShape({ item }: { item: LaidNode }): ReactElement {
  const node = item.node;
  const filled = node.state !== "todo";
  const options = {
    roughness: 1.1,
    bowing: 1,
    strokeWidth: node.level === 0 ? 2 : 1.4,
    fillStyle: "solid",
    seed: seedOf(node.key),
    stroke: STROKE,
    ...(filled ? { fill: FILL } : {}),
  };
  const drawable =
    node.level === 3
      ? generator.path(roundedRect(item.x, item.y, item.w, item.h), options)
      : generator.rectangle(item.x, item.y, item.w, item.h, options);
  return (
    <>
      {generator.toPaths(drawable).map((path, index) => (
        <path
          key={index}
          d={path.d}
          className={
            path.stroke === "none" ? `bear-pyr-f-${node.state}` : `bear-pyr-s-${node.state}`
          }
        />
      ))}
    </>
  );
}

function EdgeShape({ edge }: { edge: LaidEdge }): ReactElement {
  const middle = (edge.y1 + edge.y2) / 2;
  const drawable = generator.curve(
    [
      [edge.x1, edge.y1],
      [edge.x1, middle],
      [edge.x2, middle],
      [edge.x2, edge.y2],
    ],
    {
      roughness: 1.1,
      bowing: 1,
      strokeWidth: 1.4,
      seed: seedOf(`${edge.from}>${edge.to}`),
      stroke: STROKE,
    },
  );
  return (
    <>
      {generator.toPaths(drawable).map((path, index) => (
        <path
          key={index}
          d={path.d}
          className="bear-pyr-s-edge"
          {...(edge.dashed ? { strokeDasharray: "4 5" } : {})}
        />
      ))}
    </>
  );
}

function NodeText({ item }: { item: LaidNode }): ReactElement {
  const center = item.x + item.w / 2;
  const todo = item.node.state === "todo";
  return (
    <>
      <text
        className={todo ? "bear-pyr-t bear-pyr-t-todo" : "bear-pyr-t"}
        x={center}
        y={item.y + item.h / 2 + TEXT_DROP}
        fontSize={fontSizeOf(item.node.level)}
        textAnchor="middle"
      >
        {item.node.label}
      </text>
      {item.node.level === 3 && item.node.state === "now" && (
        <text
          className="bear-pyr-tag"
          x={center}
          y={item.y + item.h + TAG_GAP}
          textAnchor="middle"
        >
          {pyramidStrings.todayTag}
        </text>
      )}
    </>
  );
}

function NodeMark({
  item,
  onPick,
}: {
  item: LaidNode;
  onPick: ((key: string) => void) | undefined;
}): ReactElement {
  const node = item.node;
  if (node.expandable !== true) {
    return (
      <>
        <NodeShape item={item} />
        <NodeText item={item} />
      </>
    );
  }
  const pick = (): void => onPick?.(node.key);
  return (
    <g
      role="button"
      tabIndex={0}
      onClick={pick}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        pick();
      }}
    >
      <NodeShape item={item} />
      <NodeText item={item} />
      <text
        className="bear-pyr-open"
        x={item.x + item.w / 2}
        y={item.y + item.h + OPEN_DROP}
        fontSize={12}
        textAnchor="middle"
      >
        {pyramidStrings.open}
      </text>
    </g>
  );
}

export function PyramidChart({
  tree,
  onPick,
  fit = false,
  scrollToNow = false,
}: {
  tree: PyramidTree;
  onPick?: (key: string) => void;
  fit?: boolean;
  scrollToNow?: boolean;
}): ReactElement {
  const layout = layoutPyramid(tree.root, measure);
  const levels = [...new Set(layout.nodes.map((item) => item.node.level))].sort((a, b) => a - b);
  const wrap = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number | null>(null);
  const now = layout.nodes.find((item) => item.node.state === "now");
  const nowCenter = now === undefined ? null : now.x + now.w / 2;
  useEffect(() => {
    const element = wrap.current;
    if (!fit || element === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry === undefined) return;
      setContainerWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [fit]);
  const scale = (containerWidth ?? Infinity) / layout.width;
  const shrink = fit && scale >= 0.8;
  const scroll = fit ? !shrink : scrollToNow;
  useEffect(() => {
    const element = wrap.current;
    if (!scroll || nowCenter === null || element === null) return;
    element.scrollLeft = nowCenter - element.clientWidth / 2;
  }, [scroll, nowCenter]);
  return (
    <div className="bear-pyr-wrap" ref={wrap}>
      <svg
        className="bear-pyr"
        width={shrink ? "100%" : layout.width}
        height={layout.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        role="img"
        aria-label={tree.summary}
      >
        {levels.map((level) => (
          <text
            key={level}
            className="bear-pyr-level"
            x={LEVEL_LABEL_X}
            y={(LEVEL_Y[level] ?? 0) + LEVEL_LABEL_DROP}
            fontSize={12}
          >
            {pyramidStrings.levels[level] ?? ""}
          </text>
        ))}
        {layout.edges.map((edge) => (
          <EdgeShape key={`${edge.from}>${edge.to}`} edge={edge} />
        ))}
        {layout.nodes.map((item) => (
          <NodeMark key={item.node.key} item={item} onPick={onPick} />
        ))}
      </svg>
    </div>
  );
}
