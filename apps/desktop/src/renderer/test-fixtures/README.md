# test-fixtures — 契约测试用的固定样例

皮肤契约测试（`skins/contract.test.tsx`）与各皮肤的单测在这里取样例数据，不读真实库、不发模型请求。

- `samples.ts`：Markdown（覆盖各类内容节点）、消息、模型、工具调用、课程介绍。
- `panel-samples.ts`：看板面板的就绪态样例（今天 / 进度 / 阅读 / 卡片 / 日历 / 技能），并转出书房样例。
- `planbook-samples.ts`：计划本周视图的样例。
- `shelf-samples.ts`：书房列表与代读样例。

这些数据只服务测试，不在运行中的界面渲染。
