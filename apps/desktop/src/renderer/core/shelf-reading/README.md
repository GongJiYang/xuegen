# shelf-reading — 读书重设计（12-03）

总控面板「书房」里论文与读法交互的接线，给 U2b 的皮肤用。

- `panel.ts`：`ShelfReadingProps`（`ControlPanelProps` 里可选）：论文清单与改读法、做卡、论文操作的回调。
- `prompts.ts`：面板按钮发给总控的话；每条都带 `ask` 标记。`PAPER_PRIORITY_WORDS` 供界面显示优先级。
- `prompts.test.ts`：每个提示函数的正文与标记。

纯函数：不读时钟、不 import React / 皮肤 / client。
