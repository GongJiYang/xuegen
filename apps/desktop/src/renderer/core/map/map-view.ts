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
  /** 「C1 主项 · 5/15 课 · 13 知识点」。 */
  line: string;
  /** 0–1，课优先，其次节，都没有为 null。 */
  progress: number | null;
  related: string[];
  clickable: boolean;
}

export interface MapLaneView {
  name: string;
  nodes: MapNodeView[];
}

export interface MapView {
  summary: string;
  lanes: MapLaneView[];
}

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

function nodeOf(subject: MapSubject): MapNodeView {
  return {
    key: keyOf(subject),
    id: subject.id,
    name: subject.name,
    state: subject.state,
    line: lineOf(subject),
    progress: progressOf(subject),
    related: subject.related,
    clickable: subject.id !== null,
  };
}

/** 拼出学习地图的摘要与分块节点。 */
export function mapView(map: LearningMap): MapView {
  return {
    summary: mapStrings.summary(
      map.route,
      map.counts.subjects,
      map.counts.now,
      map.counts.aux,
      map.counts.concepts,
    ),
    lanes: map.layers.map((layer) => ({
      name: layer.name,
      nodes: layer.subjects.map(nodeOf),
    })),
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
