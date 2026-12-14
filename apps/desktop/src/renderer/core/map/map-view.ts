/**
 * 学习地图的节点 / 分块视图模型（纯函数）。
 *
 * 把 `map.subjects` 的报告拼成页面要的摘要、分块与节点：每门科目一行文字
 * （状态 · 课 / 节 · 知识点）与进度条宽度。顺序照报告的 `layers` 原样，
 * 不在这里排序。不碰 React、client 或时间。
 */

import type { LearningMap, MapState, MapSubject } from "@shared/learning-map.js";
import { mapStrings } from "./strings.js";

export interface MapNodeView {
  /** id 优先，没有科目页时用 `name:${name}`。 */
  key: string;
  id: string | null;
  name: string;
  state: MapState;
  tag: string;
  /** 「C1 主项 · 5/15 课 · 13 知识点」。 */
  line: string;
  /** 0–1，课优先，其次节，都没有为 null。 */
  progress: number | null;
  related: string[];
  clickable: boolean;
}

export interface MapLaneView {
  name: string;
  count: number;
  nodes: MapNodeView[];
}

export interface MapView {
  summary: string;
  now: MapNodeView[];
  lanes: MapLaneView[];
}

const PICK_PREFIX = "pick:";
const PLACEHOLDER = /^(.+?)\s+(\d+)$/;
const NOW_LIMIT = 4;

function keyOf(subject: MapSubject): string {
  return subject.id ?? `name:${subject.name}`;
}

function progressOf(subject: MapSubject): number | null {
  const counts = subject.lessons ?? subject.reading;
  if (counts === null || counts.total === 0) return null;
  return counts.done / counts.total;
}

function stateLine(subject: MapSubject): string {
  const line = mapStrings.stateLine;
  if (subject.cycle === null || subject.state === "off") return line.off();
  return line[subject.state](subject.cycle);
}

function lineOf(subject: MapSubject): string {
  const parts: string[] = [stateLine(subject)];
  if (subject.lessons !== null) {
    parts.push(mapStrings.lessons(subject.lessons.done, subject.lessons.total));
  } else if (subject.reading !== null) {
    parts.push(mapStrings.reading(subject.reading.done, subject.reading.total));
  }
  if (subject.concepts > 0) parts.push(mapStrings.concepts(subject.concepts));
  return parts.join(" · ");
}

function tagOf(subject: MapSubject, currentCycle: string | null): string {
  if (subject.state === "off") return mapStrings.offRoute;
  if (subject.state === "now" || subject.state === "aux") {
    return currentCycle ?? subject.cycle ?? mapStrings.offRoute;
  }
  return subject.cycle ?? mapStrings.offRoute;
}

function nodeOf(subject: MapSubject, currentCycle: string | null): MapNodeView {
  return {
    key: keyOf(subject),
    id: subject.id,
    name: subject.name,
    state: subject.state,
    tag: tagOf(subject, currentCycle),
    line: lineOf(subject),
    progress: progressOf(subject),
    related: subject.related,
    clickable: subject.id !== null,
  };
}

export function mergePlaceholders(nodes: MapNodeView[]): MapNodeView[] {
  const groups = new Map<string, MapNodeView[]>();
  for (const node of nodes) {
    const match = PLACEHOLDER.exec(node.name);
    if (node.state !== "todo" || match === null) continue;
    const group = `${node.tag}\u0000${match[1]}`;
    const members = groups.get(group);
    if (members === undefined) groups.set(group, [node]);
    else members.push(node);
  }

  const groupOf = new Map<string, string>();
  const merged = new Map<string, MapNodeView>();
  for (const [group, members] of groups) {
    const first = members[0];
    if (members.length < 2 || first === undefined) continue;
    merged.set(group, {
      key: `${PICK_PREFIX}${group}`,
      id: null,
      name: mapStrings.pickLater(first.tag, members.length),
      state: "todo",
      tag: first.tag,
      line: first.tag,
      progress: null,
      related: [],
      clickable: false,
    });
    for (const member of members) groupOf.set(member.key, group);
  }
  if (merged.size === 0) return nodes;

  const result: MapNodeView[] = [];
  const placed = new Set<string>();
  for (const node of nodes) {
    const group = groupOf.get(node.key);
    if (group === undefined) {
      result.push(node);
      continue;
    }
    if (placed.has(group)) continue;
    placed.add(group);
    const pick = merged.get(group);
    if (pick !== undefined) result.push(pick);
  }
  return result;
}

function isEngineeringLane(name: string): boolean {
  return name.startsWith("D") || name.includes("工程");
}

function lanesOf(map: LearningMap): MapLaneView[] {
  const lanes: MapLaneView[] = map.layers.map((layer) => ({
    name: layer.name,
    count: 0,
    nodes: mergePlaceholders(layer.subjects.map((subject) => nodeOf(subject, map.cycle))),
  }));
  const target = lanes.find((lane) => isEngineeringLane(lane.name));
  if (target !== undefined) {
    for (const lane of lanes) {
      if (lane === target) continue;
      const picks = lane.nodes.filter((node) => node.key.startsWith(PICK_PREFIX));
      if (picks.length === 0) continue;
      lane.nodes = lane.nodes.filter((node) => !node.key.startsWith(PICK_PREFIX));
      target.nodes = [...target.nodes, ...picks];
    }
  }
  return lanes
    .filter((lane) => lane.nodes.length > 0)
    .map((lane) => ({ ...lane, count: lane.nodes.length }));
}

function nowOf(lanes: MapLaneView[]): MapNodeView[] {
  const nodes = lanes.flatMap((lane) => lane.nodes);
  const main = nodes.filter((node) => node.state === "now");
  const aux = nodes.filter((node) => node.state === "aux");
  return [...main, ...aux].slice(0, NOW_LIMIT);
}

/** 拼出学习地图的摘要与分块节点。 */
export function mapView(map: LearningMap): MapView {
  const lanes = lanesOf(map);
  return {
    summary: mapStrings.summary(
      map.route,
      map.counts.subjects,
      map.counts.now,
      map.counts.aux,
      map.counts.concepts,
    ),
    now: nowOf(lanes),
    lanes,
  };
}

/**
 * 选中某科目时哪些节点加蓝框：选中节点 related 里的 id，以及 related 里含
 * 选中 id 的节点（双向）。不含选中节点本身。
 */
export function relatedKeys(view: MapView, selected: string | null): Set<string> {
  const keys = new Set<string>();
  if (selected === null) return keys;
  const keyById = new Map<string, string>();
  for (const lane of view.lanes) {
    for (const node of lane.nodes) {
      if (node.id !== null) keyById.set(node.id, node.key);
    }
  }
  for (const lane of view.lanes) {
    for (const node of lane.nodes) {
      if (node.id === selected) {
        for (const id of node.related) {
          const key = keyById.get(id);
          if (key !== undefined) keys.add(key);
        }
      }
      if (node.related.includes(selected) && node.id !== selected) keys.add(node.key);
    }
  }
  return keys;
}
