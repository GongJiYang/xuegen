# agent/canvas-grade — 画布答「想一想」

负责 `canvas-grade`：批改讲解卡末尾的 `check`，单独一次模型调用。

- `prompt.ts`：批改系统提示原样常量与提示组装（卡全文、那几页原文、题目、最近 3 次作答、这次答案）。
- `parse.ts`：校验 `{verdict, text}`，`text` 最多 200 字。
- `run.ts`：只对有 `check` 的讲解卡；重试一次；把结果追加到 `xuegen.tries`，只留最近 5 次，只改这个字段。
- `deps.ts` / `io.ts` / `call.ts`：依赖接口、真实接线、单独调用运行日志。

不负责：界面渲染、画布文件读写。
