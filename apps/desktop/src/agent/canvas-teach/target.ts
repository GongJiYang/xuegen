import type { CanvasDoc, CanvasDocNode, CanvasLessonEntry, CanvasPatch } from "../../shared/canvas-doc.js";
import type { CanvasTeachRequest, TeachSectionState, TeachState } from "../../shared/canvas-teach.js";
import { isLessonTarget, teachStateFrom } from "../../shared/canvas-teach.js";
import { sectionReleaseTone, type SectionTone } from "../../shared/canvas-tone.js";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import { findMaterialNode, materialOf } from "./deps.js";

export interface MaterialTeachTarget {
  kind: "material";
  doc: CanvasDoc;
  materialNode: CanvasDocNode;
  material: MaterialXuegen;
  section: MaterialSection;
  teach: TeachState;
  state: TeachSectionState | undefined;
}

export interface LessonTeachTarget {
  kind: "lesson";
  doc: CanvasDoc;
  lessonKey: string;
  entry: CanvasLessonEntry;
  courseTitle: string;
  topic: string;
  state: TeachSectionState | undefined;
}

export type TeachTarget = MaterialTeachTarget | LessonTeachTarget;

export function readTeachTarget(doc: CanvasDoc, request: CanvasTeachRequest): TeachTarget | string {
  if (isLessonTarget(request.materialId, request.sectionId, request.lesson)) {
    const entry = doc.xuegen.lessons?.[request.sectionId];
    if (entry === undefined) return "找不到这一节";
    return {
      kind: "lesson",
      doc,
      lessonKey: request.sectionId,
      entry,
      courseTitle: entry.courseTitle ?? entry.course,
      topic: entry.topic,
      state: entry.teach,
    };
  }
  const materialNode = findMaterialNode(doc, request.materialId);
  if (materialNode === null) return "这份资料已经不在画布上了";
  const material = materialOf(materialNode);
  if (material === null) return "这个节点不是资料";
  const section = material.sections.find((item) => item.id === request.sectionId);
  if (section === undefined) return "找不到这一节";
  const teach = teachStateFrom(materialNode.xuegen.teach);
  return {
    kind: "material",
    doc,
    materialNode,
    material,
    section,
    teach,
    state: teach[section.id],
  };
}

export function progressPatch(target: TeachTarget, nextState: TeachSectionState): CanvasPatch {
  if (target.kind === "lesson") {
    return {
      lessons: {
        [target.lessonKey]: { ...target.entry, teach: nextState },
      },
    };
  }
  return {
    setNodes: [
      {
        id: target.materialNode.id,
        xuegen: { teach: { ...target.teach, [target.section.id]: nextState } },
      },
    ],
  };
}

export function targetTone(target: TeachTarget): SectionTone {
  if (target.kind === "lesson") return target.state?.tone ?? 1;
  return target.state?.tone ?? sectionReleaseTone(target.teach, target.section.id);
}
