import type { UserMessageProps } from "../contract.js";
import { useUserText } from "../../core/content/use-user-text.js";

export function UserMessage({ message, body, styleTag, actionLabel }: UserMessageProps) {
  const you = useUserText(body || message.markdown);
  if (actionLabel) {
    return (
      <details data-role="user">
        <summary>{actionLabel}</summary>
        <p>{you}</p>
      </details>
    );
  }
  return (
    <article data-role="user">
      {styleTag && <span data-slot="style-tag">[{styleTag}]</span>}
      <p>{you}</p>
    </article>
  );
}
