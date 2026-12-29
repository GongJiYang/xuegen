# agent/canvas-review — 画布讲解卡对照原书

负责 `canvas-review` 请求（`check` / `fix` / `keep`）。每张卡写好后对照课本原文，结果写进节点的 `xuegen.review`，不占会话上下文。

- `target.ts`：找可审的卡（`xuegen.kind: "card"`、带合法 `xuegen.lesson`、`source` 指向画布上真实资料节点且小节存在），范围取卡的 `pages`，没有就取计划里这张卡的 `from` / `to`，再没有就读整个小节，前后各多一页用 `cardRange`；`contentSnapshot` 只比 `card` / `text` / `summary`，拖动、上色、作答和别的节点不算改卡；`canvasNodeReviewFrom` 校验现有 `xuegen.review`，形状不对当没有且不改原值。
- `prompt.ts`：`fix` 的系统提示和读书讲课同一份（`canvasBookTeachSystemPrompt`），用户消息给当前卡、这几处出入和原文（原文包成外来资料）。
- `parse.ts`：`fix` 回来的卡用讲课的解析（编号校验、LaTeX 与文字规整），`covers`、`terms`、`pages`、`check` 模型漏写时保留原卡的。
- `run.ts`：`check` 有合法结果直接返回不调模型；`fix` 与讲课一样检查正文 /「想一想」有没有改口，带原因重试一次；先读原文，读不到写 `verdict: "unchecked"` 和原因不算失败；审稿提示词、解析和看不懂重试一次共用 `lesson-review-core.ts`；写前重读画布，卡没了或 `card` / `text` / `summary` 和送审时不同就不写；`fix` 用讲课模型只换 `card`、`text`、`summary`（清掉旧 `review` 再自动 `check` 一次，不循环；`fix` 途中卡被删就不写），回复带改之前的快照供界面撤销；`keep` 只把 `review.kept` 写成 `true`。并发走 `agent/canvas/limit.ts`。
- `deps.ts` / `io.ts` / `call.ts`：依赖接口、真实画布 / 读原文 / 模型接线，审稿模型和旧上课共用 `agent/lesson-review-call.ts` 挑（`pickReviewModel` / `readReviewModel`），挑的是不同来源且调用抛错就改用讲课的模型再审一次，`model` / `same` 写真正审的那个；一个模型这次运行里抛过错后，后面的卡直接用讲课的模型，重启才重试；`fix` 的讲课用会话当前模型；记单独调用运行日志。

不负责：画布文件读写（`agent/canvas-store.ts`）、界面渲染、旧上课的审核。
