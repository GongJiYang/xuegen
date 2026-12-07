/**
 * 书房页的书单按科目分组（shelf-1206 ①）。纯函数：行数据从 `panel.ts` 的视图
 * 模型进来，科目顺序与标题由调用方给（总控面板的 domains）。
 *
 * 组内顺序固定：跟课读（主课教材）→ 书 / 导读行（原顺序）→ 没排的资料。组按
 * 面板的科目顺序排，面板没给的科目按 slug 字母序排在后面；不属于任何科目的
 * 全部归最后一组。没有行的科目不出组。
 */

import { compareText } from "../../../shared/text-order.js";
import { shelfReadingStrings } from "../shelf-reading/strings.js";
import type { CourseShelfRow, ShelfRow, UnplannedMaterial } from "./panel.js";

export type ShelfGroupItem =
  | { kind: "course"; row: CourseShelfRow }
  | { kind: "book"; row: ShelfRow }
  | { kind: "unplanned"; item: UnplannedMaterial };

export interface ShelfGroup {
  /** 科目 slug；「不属于科目」为 null。 */
  id: string | null;
  title: string;
  items: ShelfGroupItem[];
}

export interface ShelfGroupsInput {
  rows: ShelfRow[];
  courseRows: CourseShelfRow[];
  unplanned: UnplannedMaterial[];
  /** 总控面板的 domains（科目顺序、标题）；null 时按 slug 字母序、标题用 slug。 */
  subjects: { id: string; title: string }[] | null;
}

/** 面板没给标题的科目：没排的资料带了自己的科目名就用它，再没有就写 slug。 */
function extraTitle(
  id: string,
  subjects: ShelfGroupsInput["subjects"],
  unplanned: UnplannedMaterial[],
): string {
  if (subjects === null) return id;
  return unplanned.find((item) => item.subject === id)?.subjectTitle ?? id;
}

export function shelfGroups(input: ShelfGroupsInput): ShelfGroup[] {
  const items = new Map<string | null, ShelfGroupItem[]>();
  const push = (id: string | null, item: ShelfGroupItem): void => {
    const list = items.get(id);
    if (list === undefined) items.set(id, [item]);
    else list.push(item);
  };
  for (const row of input.courseRows) push(row.subject, { kind: "course", row });
  for (const row of input.rows) push(row.subject, { kind: "book", row });
  for (const item of input.unplanned) push(item.subject, { kind: "unplanned", item });

  const known = new Set((input.subjects ?? []).map((subject) => subject.id));
  const groups: ShelfGroup[] = [];
  for (const subject of input.subjects ?? []) {
    const list = items.get(subject.id);
    if (list !== undefined) groups.push({ id: subject.id, title: subject.title, items: list });
  }
  const extra = [...items.keys()]
    .filter((id): id is string => id !== null && !known.has(id))
    .sort(compareText);
  for (const id of extra) {
    groups.push({ id, title: extraTitle(id, input.subjects, input.unplanned), items: items.get(id) ?? [] });
  }
  const orphan = items.get(null);
  if (orphan !== undefined) groups.push({ id: null, title: shelfReadingStrings.noSubject, items: orphan });
  return groups;
}
