# agent/canvas — 画布相关的共用件

给 `canvas-teach`、`canvas-ask`、`canvas-grade`、`canvas-review` 共用：读原文、连线卡、JSON 与 LaTeX 修复、文字规整、并发上限、画布节点小工具。

- `read-section.ts`：读资料原文（PDF / md / epub），`cardPageRange` 算卡片前后各一页的页段。
- `json.ts`：修 JSON 里未转义的 LaTeX 反斜杠与字面 `\n`，解析 JSON。
- `text.ts`：`\texttt`、公式写法、标题纯文本化、正文长度与 `check` 截断、正文 / `check` 自我改口检查（不误伤正常讲法和代码公式）。
- `limit.ts`：全局最多 2 次模型调用，带原因重试一次。
- `nodes.ts`：节点/资料读取、唯一 id、补丁合并。
- `linked.ts`：连线卡全文（最多 3 张）。
- `prompt-text.ts`：把原文包成外来资料。

不负责：画布文件读写（`agent/canvas-store.ts`）、界面渲染。
