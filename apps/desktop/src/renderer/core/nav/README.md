# nav — 侧栏导航

总控改版（设计稿 `control-chat-first-1205`）的侧栏逻辑，皮肤无关：

- `strings.ts`：侧栏文案（`core/strings.ts` 已到上限，单放）。
- `sidebar-view.ts`：`sidebarView(tabs, sessions)` 把标题栏标签和今天没有标签的课程合并成侧栏列表，纯函数。
- `use-nav-page.ts`：`useNavPage()` 记住侧栏当前页（会话 / 计划本 / 书房 / 每日必做 / 科目），存 localStorage；旧存档里的 `cards` 当成 `routine`。
- `use-sidebar-collapsed.ts`：收起状态（localStorage + ⌘B + 899px 窄窗按收起显示）。
- `escape-blockers.ts`：按 Esc 前要避开的选择器（弹框、菜单、搜索框等），侧栏和撤回提问共用。
