# agent/canvas-find — 画布找资料

负责 `canvas-find`：选中画布上一张卡（或写一段话），按概念难易找几份合适的文章、讨论、论文或书。不写画布文件，不开会话，不调模型。

- `provider.ts`：`FindInput` / `FindOutput` / `FindProvider` 接口与 `pickProvider(env)`。目前只有一种提供者：开发版里 `XUEGEN_FIND_SAMPLE` 指向一个 JSON 文件时用 `sample.ts`；打包版不认这个变量。
- `sample.ts`：读示例 JSON（顶层 `auto` 或 `direction` 指定 `auto` 用哪一组，`article` / `paper` 两组各有 `note` 与 `items`），按 `prefer` 取组，跳过 `exclude` 里的 url / id，等 1.2 秒再返回。
- `run.ts`：没有这张画布或节点回 `failed`；没有提供者时没填 Exa 密钥回 `no-key`、填了回 `not-ready`；有提供者就调用、`cleanFindItems` 清洗后回复；出错回 `failed`，错误里不出现密钥。空结果也是 `ok: true` + `items: []`。
- `deps.ts` / `io.ts` / `call.ts`：依赖接口、真实接线与单独调用运行日志。

接 Exa：新加 `exa.ts` 实现 `FindProvider`，在 `pickProvider` 里按 `XUEGEN_KEY_EXA_API_KEY` 选它；界面与协议不用改。
