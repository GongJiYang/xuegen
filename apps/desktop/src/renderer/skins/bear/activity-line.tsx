/**
 * The activity card under an answer while it runs: the avatar's mood, what 学根
 * is doing, the elapsed time, and the current flow's step cells.
 */

import { ShimmeringText } from "@animate-ui/react/primitives/texts/shimmering";
import type { ThinkingProps } from "../contract.js";
import type { Activity } from "../../core/chat/activity.js";
import { MiniBot } from "./control-bot.js";

export function Thinking({ label }: ThinkingProps) {
  return (
    <div className="bear-thinking" role="status">
      <ShimmeringText text={label} />
    </div>
  );
}

function stepState(step: number, current: number): "done" | "cur" | "todo" {
  if (step < current) return "done";
  if (step === current) return "cur";
  return "todo";
}

export function ActivityLine({ activity, leaving }: { activity: Activity; leaving: boolean }) {
  const progress = activity.progress;
  return (
    <div className={`bear-activity bear-card bear-card--fill${leaving ? " is-leaving" : ""}`}>
      <div className="bear-activity-row">
        <MiniBot mood={activity.mood} size={24} />
        <span className="bear-activity-label" key={activity.label}><Thinking label={activity.label} /></span>
        {activity.meta && (
          <span className={activity.long ? "bear-activity-meta is-long" : "bear-activity-meta"}>
            {activity.meta}
          </span>
        )}
      </div>
      {progress && (
        <ol className="bear-activity-steps" aria-label={activity.label}>
          {Array.from({ length: progress.total }, (_, i) => (
            <li key={i} data-state={stepState(i + 1, progress.current)} />
          ))}
        </ol>
      )}
    </div>
  );
}
