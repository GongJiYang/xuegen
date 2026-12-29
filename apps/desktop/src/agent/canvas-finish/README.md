# agent/canvas-finish — 画布「学完了」

负责：`canvas-finish` 请求（`write` / `stop` / `status`）；把画布上一节课的讲解卡、贴在上面的提问和作答按顺序拼成一份学习材料（`material.ts` 的 `lessonMaterialMarkdown`），卡片和审核沿用 `agent/lecture-raw.ts` 的 `cardMarkdown`；讲课原文的文件头走同一文件的 `canvasLectureRawMarkdown`。

- `deps.ts` / `io.ts`：外部依赖接口与真实接线（读画布、查记录状态、清自己的旧暂存、开内存里的后台课程会话、记运行日志、定时器）。
- `prompt.ts`：材料转成给模型的补写提示，材料用 `guard/untrusted.ts` 的外来文字包法隔开，不截断。
- `reason.ts`：从工具报错、`check` 的问题列表、模型错误里取一行可读原因，去掉路径、命令和堆栈；碰到「读了外来资料这一轮不能写库」的拒绝，改成「写的时候读了外来资料，按安全规则没有写库」。
- `session-run.ts`：订阅后台会话事件，收集 `check` 失败或模型报错的说法，到 20 分钟就停。
- `run.ts`：全应用同一时间只跑一个补写，其他排队；同一条记录重复 `write` 接到同一个上；`stop` 停会话、等工具做完、清自己的暂存；不管成败都关会话、判断记录是否真的不再是待写；`stop` 后原来的 `write` 回「已停下」。
- `staging.ts`：只清理带 `.canvas-finish` 且未提交的暂存；别人的暂存不碰。
- `call.ts`：把 `canvas-finish` 侧调用接进 `side-calls.ts`；不依赖当前打开的会话。

不负责：界面和按钮、`finish` / `unfinish` 的调用时机（下一张）；收课脚本本身、权限守卫规则、画布文件读写。后台会话不装 `book_pages`，不翻原书、不读 `raw/` 和 `clippings/`、不联网；读了外来资料的那一轮 `course_close` 被守卫拒绝，原因照安全规则显示。
