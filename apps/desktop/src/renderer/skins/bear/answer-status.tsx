import type { JSX } from "react";
import { ModelErrorStatus } from "./model-error-status.js";

export interface AnswerStatusProps {
  raw: string;
  hasText: boolean;
  onRetry(): void;
  onRetract?: (() => void) | undefined;
  provider?: string | undefined;
}

export function AnswerStatus({
  raw,
  hasText,
  onRetry,
  onRetract,
  provider,
}: AnswerStatusProps): JSX.Element {
  return (
    <ModelErrorStatus
      raw={raw}
      hasText={hasText}
      onRetry={onRetry}
      onRetract={onRetract}
      provider={provider}
    />
  );
}
