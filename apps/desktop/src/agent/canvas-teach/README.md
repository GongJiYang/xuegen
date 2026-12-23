# agent/canvas-teach — 画布讲课

负责：`canvas-teach` 请求（`next` / `prepare`）。每张卡单独一次模型调用，不用会话、不用工具；程序把卡、连线和小节进度写进画布文件。

- `prompt.ts`：讲课系统提示与首次（定计划 + 第 1 张）、后续每张的提示组装；把原文包成外来资料，接上 `canvas` 角色的学习设定。
- `parse.ts`：修复 JSON 里未转义的 LaTeX 反斜杠（只把已知命令当 LaTeX，代码块和反引号里按换行；解析后再把段落里残留的字面 `\n` 换掉）；校验计划（最多 20 张）和卡片（`cardFromArgs`，保留 `covers`）、小结；正文去掉 `\texttt` 写法、统一 `\(…\)` / `\[…\]` 公式写法（`\[…\]` 前后有文字时拆段，超过 8 段留在行内；代码块和反引号不动）；标题去掉 `$…$`、`\sqrt` 等公式写法；`check` 截掉问句后的答案。
- `card-text.ts`：正文长度检查（合计 > 560 字，代码块不算）、`\texttt` 改反引号代码、`\(…\)` / `\[…\]` 公式统一、标题纯文本化、`check` 截断。
- `read-section.ts`：`readSectionText` —— PDF 用 `pdftotext -layout` 加页码标记，md 每 20 行加行号标记，epub 按 href 与锚点切；上限 40 页、6 万字。
- `operation.ts` / `run.ts` / `limit.ts`：next/prepare 状态机、写回前重读画布、正文太长带原因重试一次（第二次两份里取短的那份收下）、同小节请求合并与全局最多 2 次模型调用。
- `cards.ts`：卡片节点、连线、小节进度补丁与前后卡片上下文（含连线卡全文）。
- `deps.ts` / `io.ts`：依赖接口与真实画布 / 模型 / 设定接线。

不负责：画布文件读写（`agent/canvas-store.ts`）、界面渲染。
