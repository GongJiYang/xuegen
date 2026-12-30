import type { CanvasPatch } from "../../shared/canvas-doc.js";
import type {
  CanvasReviewBefore,
  CanvasReviewReply,
  CanvasReviewRequest,
} from "../../shared/canvas-review.js";
import { pagesLabel } from "../../shared/book-pages.js";
import { teachCardMarkdown } from "../../shared/canvas-teach.js";
import type { LessonReview } from "../../shared/lesson-calls.js";
import { cardPromptMarkdown } from "../lecture-raw.js";
import { completeLessonReview, reviewUserPrompt } from "../lesson-review-core.js";
import { completeValidated } from "../canvas/limit.js";
import { shorterTeach, withLengthCheck } from "../canvas-teach/context.js";
import type { CanvasReviewDeps } from "./deps.js";
import { parseFixReply } from "./parse.js";
import { fixPrompt } from "./prompt.js";
import {
  contentSnapshot,
  reviewCardTarget,
  validReviewOf,
  type ReviewCardTarget,
} from "./target.js";

function failReply(request: CanvasReviewRequest, error: string): CanvasReviewReply {
  return { type: "canvas-review-reply", requestId: request.requestId, ok: false, error };
}

function okReply(
  request: CanvasReviewRequest,
  review: LessonReview | null,
  before?: CanvasReviewBefore,
): CanvasReviewReply {
  return {
    type: "canvas-review-reply",
    requestId: request.requestId,
    ok: true,
    review,
    ...(before === undefined ? {} : { before }),
  };
}

function uncheckedReview(reason: string, deps: CanvasReviewDeps): LessonReview {
  return {
    verdict: "unchecked",
    issues: [],
    reason,
    model: deps.reviewModel.id,
    same: deps.reviewModel.same,
  };
}

function sourceLabel(target: ReviewCardTarget): string {
  return `《${target.material.title}》${target.section.title}`;
}

function writeReview(
  request: CanvasReviewRequest,
  deps: CanvasReviewDeps,
  snapshot: string,
  review: LessonReview,
): LessonReview | null {
  const latest = deps.readDoc(request.canvasId);
  const node = latest.nodes.find((item) => item.id === request.nodeId);
  if (node === undefined || contentSnapshot(node) !== snapshot) return null;
  const patch: CanvasPatch = { setNodes: [{ id: node.id, xuegen: { review } }] };
  deps.patchDoc(request.canvasId, patch, deps.now());
  return review;
}

type CheckOutcome =
  | { ok: true; review: LessonReview | null }
  | { ok: false; error: string };

async function performCheck(
  request: CanvasReviewRequest,
  deps: CanvasReviewDeps,
  force: boolean,
): Promise<CheckOutcome> {
  const doc = deps.readDoc(request.canvasId);
  const target = reviewCardTarget(doc, request.nodeId);
  if (target === null) return { ok: true, review: null };
  if (!force) {
    const existing = validReviewOf(target.node);
    if (existing !== null) return { ok: true, review: existing };
  }
  const snapshot = contentSnapshot(target.node);
  let sourceText: string;
  try {
    sourceText = await deps.readSection(target.material, target.section, target.range);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const saved = writeReview(request, deps, snapshot, uncheckedReview(reason, deps));
    return { ok: true, review: saved };
  }
  const user = reviewUserPrompt(
    cardPromptMarkdown(target.cardView),
    sourceLabel(target),
    sourceText,
  );
  const result = await completeLessonReview({
    user,
    model: deps.reviewModel,
    complete: deps.completeReview,
  });
  if (!result.ok) return { ok: false, error: result.error };
  const saved = writeReview(request, deps, snapshot, result.review);
  return { ok: true, review: saved };
}

async function runCheck(
  request: CanvasReviewRequest,
  deps: CanvasReviewDeps,
): Promise<CanvasReviewReply> {
  const outcome = await performCheck(request, deps, false);
  if (!outcome.ok) return failReply(request, outcome.error);
  return okReply(request, outcome.review);
}

function runKeep(request: CanvasReviewRequest, deps: CanvasReviewDeps): CanvasReviewReply {
  const doc = deps.readDoc(request.canvasId);
  const node = doc.nodes.find((item) => item.id === request.nodeId);
  if (node === undefined) return okReply(request, null);
  const review = validReviewOf(node);
  if (review === null || review.verdict !== "doubt" || review.kept === true) {
    return okReply(request, review);
  }
  const latest = deps.readDoc(request.canvasId);
  const latestNode = latest.nodes.find((item) => item.id === request.nodeId);
  if (latestNode === undefined) return okReply(request, null);
  const latestReview = validReviewOf(latestNode);
  if (latestReview === null || JSON.stringify(latestReview) !== JSON.stringify(review)) {
    return okReply(request, null);
  }
  const next: LessonReview = { ...latestReview, kept: true };
  deps.patchDoc(
    request.canvasId,
    { setNodes: [{ id: latestNode.id, xuegen: { review: next } }] },
    deps.now(),
  );
  return okReply(request, next);
}

function beforeOf(target: ReviewCardTarget, review: LessonReview): CanvasReviewBefore {
  return {
    card: target.card,
    ...(typeof target.node.text === "string" ? { text: target.node.text } : {}),
    ...(typeof target.node.xuegen.summary === "string" ? { summary: target.node.xuegen.summary } : {}),
    review,
  };
}

async function runFix(
  request: CanvasReviewRequest,
  deps: CanvasReviewDeps,
): Promise<CanvasReviewReply> {
  const doc = deps.readDoc(request.canvasId);
  const target = reviewCardTarget(doc, request.nodeId);
  if (target === null) return okReply(request, null);
  const review = validReviewOf(target.node);
  if (review === null || review.verdict !== "doubt" || review.issues.length === 0 || review.kept === true) {
    return okReply(request, review);
  }
  const before = beforeOf(target, review);
  const snapshot = contentSnapshot(target.node);
  let sourceText: string;
  try {
    sourceText = await deps.readSection(target.material, target.section, target.range);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return failReply(request, `读不到原文：${reason}`);
  }
  const prompt = fixPrompt({
    card: target.card,
    summary: before.summary ?? "",
    issues: review.issues,
    materialTitle: target.material.title,
    sourceText,
    settings: deps.settings(),
  });
  const result = await completeValidated(
    { complete: deps.completeTeach },
    prompt.systemPrompt,
    prompt.user,
    (raw) => withLengthCheck(parseFixReply(raw, target.card)),
    shorterTeach,
  );
  if (!result.ok) return failReply(request, `没改出来：${result.reason}`);
  const latest = deps.readDoc(request.canvasId);
  const latestNode = latest.nodes.find((item) => item.id === request.nodeId);
  if (latestNode === undefined || contentSnapshot(latestNode) !== snapshot) {
    return okReply(request, null);
  }
  const at = deps.now();
  const pages =
    result.value.card.pages === undefined
      ? undefined
      : pagesLabel({
          format: target.material.format,
          pageOffset: target.material.pageOffset,
          range: result.value.card.pages,
        });
  deps.patchDoc(
    request.canvasId,
    {
      setNodes: [
        {
          id: latestNode.id,
          text: teachCardMarkdown(result.value.card, pages),
          xuegen: {
            card: result.value.card,
            summary: result.value.summary,
            review: undefined,
          },
        },
      ],
    },
    at,
  );
  const recheck = await performCheck(request, deps, true);
  return okReply(request, recheck.ok ? recheck.review : null, before);
}

export async function runCanvasReview(
  request: CanvasReviewRequest,
  deps: CanvasReviewDeps,
): Promise<CanvasReviewReply> {
  try {
    if (request.action === "check") return await runCheck(request, deps);
    if (request.action === "keep") return runKeep(request, deps);
    return await runFix(request, deps);
  } catch (error) {
    return failReply(request, error instanceof Error ? error.message : String(error));
  }
}
