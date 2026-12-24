import type { CanvasDocNode } from "@shared/canvas-doc.js";
import { answerXuegenFrom } from "@shared/canvas-ask.js";
import {
  farAnswerFit,
  farLessonFit,
  farMaterialFit,
  fitFarMeta,
  lessonFarSummary,
  materialFarMeta,
  materialFarMetaShort,
} from "./far-view.js";
import { materialOf } from "./material-view.js";
import { conceptOf } from "./concept-view.js";
import { lessonCardOf, type SectionProgress } from "./teach-view.js";

export interface FarOverlay {
  farTitleLines: number;
  farTitleSmall: boolean;
  farBodyLines: number;
  farMetaText?: string;
}

export function farOverlayForNode(input: {
  node: CanvasDocNode;
  cardWidth: number;
  cardHeight: number;
  scale: number;
  progress: Readonly<Record<string, SectionProgress>>;
}): FarOverlay | null {
  const lesson = lessonCardOf(input.node);
  if (lesson !== null) {
    const fit = farLessonFit({
      cardHeight: input.cardHeight,
      cardWidth: input.cardWidth,
      scale: input.scale,
      title: lesson.card.title,
      summary: lessonFarSummary(lesson.summary, lesson.card.paragraphs),
    });
    return {
      farTitleLines: fit.titleLines,
      farTitleSmall: fit.titleSmall,
      farBodyLines: fit.summaryLines,
    };
  }
  const answer = answerXuegenFrom(input.node.xuegen);
  if (answer !== null) {
    const fit = farAnswerFit({
      cardHeight: input.cardHeight,
      cardWidth: input.cardWidth,
      scale: input.scale,
      title: answer.answer.title,
      summary: lessonFarSummary(answer.summary, answer.answer.paragraphs),
    });
    return {
      farTitleLines: fit.titleLines,
      farTitleSmall: fit.titleSmall,
      farBodyLines: fit.summaryLines,
    };
  }
  const concept = conceptOf(input.node);
  if (concept !== null) {
    const fit = farLessonFit({
      cardHeight: input.cardHeight,
      cardWidth: input.cardWidth,
      scale: input.scale,
      title: concept.title,
      summary: lessonFarSummary(concept.summary, []),
      minTitleLines: 1,
    });
    return {
      farTitleLines: fit.titleLines,
      farTitleSmall: fit.titleSmall,
      farBodyLines: fit.summaryLines,
    };
  }
  const material = materialOf(input.node);
  if (material === null) return null;
  const fullMeta = materialFarMeta(material, input.progress);
  const farMetaText = fitFarMeta(
    fullMeta,
    materialFarMetaShort(material),
    input.cardWidth * input.scale - 24,
  );
  const fit = farMaterialFit({
    cardHeight: input.cardHeight,
    cardWidth: input.cardWidth,
    scale: input.scale,
    title: material.title,
  });
  return {
    farTitleLines: fit.titleLines,
    farTitleSmall: fit.titleSmall,
    farBodyLines: fit.metaLines,
    farMetaText,
  };
}
