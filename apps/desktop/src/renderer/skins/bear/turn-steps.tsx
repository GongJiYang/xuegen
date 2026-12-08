/** 一轮回答展开后：按步骤分组的人话行，每行点开看原始调用（steps-1118 C）。 */
import { Fragment, type ReactNode } from "react";
import type { ToolCallView } from "@shared/protocol.js";
import type { CallGroup } from "../../core/flow/flow-progress.js";

export function TurnSteps({ groups, renderCall }: { groups: CallGroup[]; renderCall(call: ToolCallView): ReactNode }) {
  return (
    <div className="bear-turn-steps">
      {groups.map((group) => (
        <section key={group.title || "all"} className={group.internal ? "bear-turn-step is-internal" : "bear-turn-step"}>
          {group.title !== "" && <h6 className="bear-turn-step-h">{group.title}</h6>}
          {group.lines.map((line, i) => (
            <details key={i} className="bear-turn-line">
              <summary>
                {line.text}
                {line.count > 1 && <span className="bear-turn-count"> ×{line.count}</span>}
              </summary>
              {line.calls.map((call) => <Fragment key={call.toolCallId}>{renderCall(call)}</Fragment>)}
            </details>
          ))}
        </section>
      ))}
    </div>
  );
}
