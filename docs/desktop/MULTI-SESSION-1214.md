# 切会话不打断（#178）设计说明 · 12-14

## 现状
- 代理进程（`agent/index.ts` 的 `AgentHost`）只有一个 Pi 会话；`open-session` / `new-session` 调 `restart()`：先 `stopSessionForRestart`（中止正在答的那轮）再建新会话。
- 界面 `core/chat/use-switch-guard.ts` 在回答中拦住切换，弹「等它说完 / 切换」。
- 每条发往界面的消息已经由 `withSessionId` 盖上 `sessionId`，界面按它丢掉不属于当前会话的事件。

## 方案（选「一个进程多个会话」，不是 issue 原写的「一个会话一个进程」）
理由：沙盒 `SandboxManager` 是进程级单例、环境隔离在进程启动时做一次；多会话共用一个进程，改动集中在 `AgentHost`，不动主进程和 IPC；崩溃仍由主进程整体重启（和现在一样）。

1. **会话池**：`AgentHost` 持有 `Map<sessionId, Entry>`，Entry = { session、unsubscribe、mapperState、history、role }。`active` 指当前界面在看的那个。
2. **切换不停**：`open-session` / `new-session` / `continue-session` 时，旧的 active 若在回答（`isStreaming`）就留在池里继续答；不在回答就 `dispose` 掉（省内存）。目标会话已在池里就直接切过去，不重建。
3. **只转发 active**：池里非 active 会话的事件照常更新它自己的 Entry（mapper、history、运行记录），但不发给界面。切回来时发完整快照（`ready` + `history`，history 里含已经流出的半截回答），之后接着转发。
4. **上限 4 个同时回答**：第 5 个会话要 `prompt` 时回 `error`「已有 4 个会话在回答，等一个答完再发」。
5. **后台答完**：非 active 会话 `agent_settled` 后 `dispose` 并移出池，发一条 `busy-sessions`（见下）。
6. **新消息 `busy-sessions`**：`{ type: "busy-sessions", sessionFiles: string[] }`，池里正在回答的会话文件列表，有变化就发。界面侧栏据此画呼吸点（设计稿 remaining-1214 ⑦）。
7. **界面**：去掉切换确认弹框（`use-switch-guard` 只剩「直接切」）；`busy-sessions` 存进一个小钩子给侧栏用。

## 拆单
- 178-1 代理：会话池 + 只转发 active + 上限 + `busy-sessions` 消息（协议类型与守卫）。
- 178-2 界面 core：切换不再拦；`useBusySessions()`；去掉 carriedDraft 相关逻辑。
- 178-3 Bear：侧栏呼吸点、答完加粗（等设计稿批）。
- 验收：评测 open-lesson / close-lesson；真机：A 会话回答中切到 B 发问，A、B 都答完，切回 A 内容完整。
