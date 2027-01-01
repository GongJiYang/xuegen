# nav — 侧栏导航

总控改版（设计稿 `control-chat-first-1205`）的侧栏逻辑，皮肤无关：

- `strings.ts`：侧栏文案（`core/strings.ts` 已到上限，单放）：导航、搜索占位「搜索画布和对话」、以前的对话、多久以前、新建输入框占位等。
- `sidebar-view.ts`：`sidebarView(tabs, sessions)` 把标题栏标签和今天没有标签的课程合并成侧栏列表，纯函数。
- `use-nav-page.ts`：`useNavPage()` 记住侧栏当前页（会话 / 计划本 / 书房 / 每日必做 / 科目），存 localStorage；旧存档里的 `cards` 当成 `routine`。
- `use-sidebar-collapsed.ts`：收起状态（localStorage + ⌘B + 899px 窄窗按收起显示）。
- `escape-blockers.ts`：按 Esc 前要避开的选择器（弹框、菜单、搜索框等），侧栏和撤回提问共用。
- `canvas-list.ts`：侧栏一个列表的数据：`buildCanvasList` 把科目文件夹、没连上科目的课程文件夹和其余画布合成一份 `SidebarEntry`（对话全带上、今天有课、等答、忙、最近使用时间，用 `worked` 不算 `updated`，空的不参与、科目只看对话；`subjectsReady` 为 false 时不列 `course:` 项），按 `shared/sidebar-layout.ts` 的 `applyLayout` 排顺序（没有布局时按原来那套：今天有课的在前、最近用过的在前、名字），`sidebarCanvasItems` 判断哪些画布已归科目，`filterCanvasList` 按名字或对话标题搜（对上的对话一起返回），`selectedEntryKey` 选当前高亮的那一项，`agoLabel` 写「多久以前」（文案在 `strings.ts`）。纯函数，不碰 React、不读时钟；Bear 侧栏列表、菜单和窄栏方块都只读它。
- `use-sidebar-layout.ts`：`useSidebarLayout` 读 `<库>/wiki/canvases/sidebar.json`（`sidebar.read` / `sidebar.update`），监听库变化；由外壳传同一个渲染里算出的 `ready`（画布列表读完、`folders` 的 `domains` 到了、会话列表读完，读失败也算读完），到齐后按旧排序写一次 seed，之后出现新项写 insert 放最前面；`seed` / `insert` 都跳过已经归了科目的 `course:` 键；坏文件提示一句「侧栏的顺序文件坏了，已另存一份，顺序重新排过」；读失败不写半份顺序，写不进去本次按内存里固定的顺序走、只试一次。
