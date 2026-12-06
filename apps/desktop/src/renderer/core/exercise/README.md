# exercise — 「检查理解」答题栏（core）

设计稿：`docs/wiki/public/designs/answer-panel-1205.html`。这里只有皮肤无关的状态、请求和文案，界面在下一张单的 Bear 答题栏。

- `strings.ts`：答题栏全部文案（`core/strings.ts` 已到行数上限，单独放这里）。
- `answer-state.ts`：纯函数状态机 `answerReducer`；`settledUnreported` 找出还没汇报的已判题，`priorText` 把一题的往来拼成后端 `prior`。
- `request.ts`：`requestExercise`，经 `client.ts` 发 `exercise`、等同 `requestId` 的 `exercise-reply`，超时给「批改超时」。
- `result-message.ts`：`answersMessage`，关栏时发给学根的纯文本结果（带 `⟦xuegen:answers⟧`）。
- `use-answer-panel.ts`：把状态机接到消息与后端请求上的 hook，界面只通过它操作。
