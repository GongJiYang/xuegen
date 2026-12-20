export type CheckStatus = "idle" | "grading" | "right" | "partial" | "wrong" | "skipped" | "failed";

export interface CardCheck {
  n: number;
  question: string;
  draft: string;
  answer: string | null;
  status: CheckStatus;
  feedback: string | null;
  hints: string[];
  hinting: boolean;
  reported: boolean;
}

const VERDICT_LABEL: Record<"right" | "partial" | "wrong", string> = {
  right: "对",
  partial: "部分对",
  wrong: "没对",
};

function oneLine(text: string): string {
  return text
    .replace(/\s*\n+\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isReportable(check: CardCheck): boolean {
  return (
    (check.status === "right" ||
      check.status === "partial" ||
      check.status === "wrong" ||
      check.status === "skipped") &&
    !check.reported
  );
}

function section(check: CardCheck): string {
  const head = `第 ${check.n} 张：${oneLine(check.question)}`;
  if (check.status === "skipped") return `${head}\n    跳过了`;
  const verdict =
    check.status === "right" || check.status === "partial" || check.status === "wrong"
      ? VERDICT_LABEL[check.status]
      : VERDICT_LABEL.partial;
  const lines = [
    head,
    `    我的答案：${check.answer ?? ""}`,
    `    批改：${verdict}。${oneLine(check.feedback ?? "")}`,
  ];
  if (check.hints.length > 0) lines.push(`    （用了 ${check.hints.length} 次提示）`);
  return lines.join("\n");
}

export function cardCheckReport(checks: readonly CardCheck[]): string | null {
  const reportable = checks.filter(isReportable).sort((a, b) => a.n - b.n);
  if (reportable.length === 0) return null;
  const body = reportable.map(section).join("\n");
  return [
    "学习卡小题的结果（我在卡上答的，批改已经看过了）：",
    "",
    body,
    "",
    "没答对或跳过的地方，在后面的卡里用一两句补上；不要再批改一遍。",
  ].join("\n");
}
