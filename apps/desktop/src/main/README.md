# main — 主进程

负责：窗口与菜单（自建菜单不含页面缩放项；页面缩放锁在 1，⌘+ / ⌘- 由渲染进程改正文档位）、IPC 路由（`IPC_CHANNEL` / `SETTINGS_CHANNEL` / `DATA_CHANNEL`）、启动与守护 agent 进程（崩溃时报告并可重启）、监听 `wiki/courses/*.md` 与 `notes/` 文件变化并通知渲染进程、读写界面设置 `~/.xuegen/desktop.json`（`settings.ts`，原子写入）、知识库数据通道（`data/`）。

不负责：模型调用、会话逻辑、界面渲染。

`agent-process.ts`：agent 子进程的启动、消息转发与崩溃重启；后台发来 `fatal` 时记下它坏了，`agent.restart` 时先结束再启动新的，退出回调按进程引用认准当前进程；记住后台报来的当前会话文件和角色，自动重启与 `agent.restart` 时经 `XUEGEN_RESUME_SESSION` 交给新后台。`resume-session.ts`：记住当前会话的纯函数。`agent-restart.ts`：这两条判断的纯函数（`planAgentRestart` / `planAgentExit`）。

`data/`：数据通道实现——调用 skill 脚本、只读 AnkiConnect、技能列举与安装。详见 `data/README.md`。
