# agent/canvas-finish — 画布「学完了」

负责：把画布上一节课的讲解卡、贴在上面的提问和作答按顺序拼成一份学习材料（`material.ts` 的 `lessonMaterialMarkdown`），
卡片和审核沿用 `agent/lecture-raw.ts` 的 `cardMarkdown`；讲课原文的文件头走同一文件的 `canvasLectureRawMarkdown`。

不负责：开后台会话、调模型、写库、跑收课脚本、改界面。
