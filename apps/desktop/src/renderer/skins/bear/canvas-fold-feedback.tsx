import { useEffect, useRef, useState, type JSX } from "react";
import type { CourseFeedback } from "@shared/course-end.js";
import * as client from "../../core/client.js";
import { endArticle } from "../../core/lesson-article/strings.js";
import { Seg } from "./end-seg.js";

export function FoldFeedback({
  nodeId,
  slug,
  record,
  saved,
  onNotify,
}: {
  nodeId: string;
  slug: string;
  record: string;
  saved: CourseFeedback | null;
  onNotify?: ((message: string) => void) | undefined;
}): JSX.Element {
  const [amount, setAmount] = useState<string | null>(saved?.amount ?? null);
  const [level, setLevel] = useState<string | null>(saved?.level ?? null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const baselineRef = useRef<{ amount: string | null; level: string | null }>({
    amount: saved?.amount ?? null,
    level: saved?.level ?? null,
  });
  useEffect(() => {
    baselineRef.current = { amount: saved?.amount ?? null, level: saved?.level ?? null };
    if (savingRef.current) return;
    setAmount(saved?.amount ?? null);
    setLevel(saved?.level ?? null);
  }, [saved?.amount, saved?.level]);
  const submit = async (nextAmount: string | null, nextLevel: string | null): Promise<void> => {
    if (nextAmount === null || nextLevel === null || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await client.data({
        kind: "course.feedback",
        slug,
        record,
        amount: nextAmount,
        level: nextLevel,
      });
      if (!result.ok) throw new Error(result.error);
      baselineRef.current = { amount: nextAmount, level: nextLevel };
    } catch (error) {
      setAmount(baselineRef.current.amount);
      setLevel(baselineRef.current.level);
      onNotify?.(error instanceof Error ? error.message : String(error));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const chooseAmount = (value: string): void => {
    setAmount(value);
    if (level !== null) void submit(value, level);
  };
  const chooseLevel = (value: string): void => {
    setLevel(value);
    if (amount !== null) void submit(amount, value);
  };
  return (
    <div className="bear-fold-feedback" onPointerDown={(event) => event.stopPropagation()}>
      <div className="bear-fold-field">
        <span className="bear-fold-label">{endArticle.amount}</span>
        <Seg
          name={`fold-${nodeId}-amount`}
          label={endArticle.amount}
          options={endArticle.amounts}
          value={amount}
          onChange={chooseAmount}
          disabled={saving}
          arrowKeys
        />
      </div>
      <div className="bear-fold-field">
        <span className="bear-fold-label">{endArticle.difficulty}</span>
        <Seg
          name={`fold-${nodeId}-level`}
          label={endArticle.difficulty}
          options={endArticle.levels}
          value={level}
          onChange={chooseLevel}
          disabled={saving}
          arrowKeys
        />
      </div>
    </div>
  );
}
