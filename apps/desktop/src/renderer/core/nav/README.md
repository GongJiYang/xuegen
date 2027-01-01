# nav — 侧栏导航

总控改版（设计稿 `control-chat-first-1205`）的侧栏逻辑，皮肤无关：

- `strings.ts`：侧栏文案（`core/strings.ts` 已到上限，单放）：导航、搜索占位「搜索画布和对话」、以前的对话、多久以前、新建输入框占位等。
- `sidebar-view.ts`：`sidebarView(tabs, sessions)` 把标题栏标签和今天没有标签的课程合并成侧栏列表，纯函数。
- `use-nav-page.ts`：`useNavPage()` 记住侧栏当前页（会话 / 计划本 / 书房 / 每日必做 / 科目），存 localStorage；旧存档里的 `cards` 当成 `routine`。
- `use-sidebar-collapsed.ts`：收起状态（localStorage + ⌘B + 899px 窄窗按收起显示）。
- `escape-blockers.ts`：按 Esc 前要避开的选择器（弹框、菜单、搜索框等），侧栏和撤回提问共用。
- `canvas-list.ts`：侧栏一个列表的数据：`buildCanvasList` 把科目文件夹、没连上科目的课程文件夹、布局里 `chat:` 键放进领域的对话和其余画布合成一份 `SidebarEntry`（对话全带上、今天有课、等答、忙、最近使用时间，用 `worked` 不算 `updated`，空的不参与、科目只看对话；`subjectsReady` 为 false 时不列 `course:` 项）；放进领域的对话自成一项（`open: "chat"`，`isChat: true`，名字取 `folders.ts` 算好的 `chatName`，上课的对话是「<科目名> Dn · <主题>」，没主题省 `·`，科目取不到用课程短名，书的对话和别的照旧用标题，不再出现在科目的「以前的对话」里），文件没了的跳过、键留在布局里，认领规则在 `folders.ts` 里先认领；按 `shared/sidebar-layout.ts` 的 `groupSidebar` / `applyLayout` 分组排顺序（没有布局时按原来那套：今天有课的在前、最近用过的在前、名字；科目没了画布还在时和 `applyLayout` 共用 `layoutAnchorOf` 留在原领域和位置），`suggestAreas` 供第一次建议，`sidebarCanvasItems` 判断哪些画布已归科目，`filterCanvasList`（拆在 `canvas-list-filter.ts`）按名字或对话标题搜（对上的对话一起返回），`selectedEntryKey` 选当前高亮的那一项，`agoLabel` 写「多久以前」（文案在 `strings.ts`）。纯函数，不碰 React、不读时钟；Bear 侧栏列表、菜单和窄栏方块都只读它。`chat-key.ts` 认 `chat:` 键和从会话路径取文件名。
- `rail-label.ts`：`railTileText` 算窄栏块上的前两个字（先去所有空白，按用户看到的字用 `Intl.Segmenter` 取前两个，表情和附加符号算一个；一个字就写一个，空了写「…」）。
- `folders.ts`：科目 / 课程 / 往日总控 / 其他的会话分组，另有 `chat:` 键先认领（`layout` 或 `chatKeys` 传进来），文件没了不生成项；`lessonOnly` / `subjectFor` / `courseChatName` 拆在 `folders-subjects.ts`。`entry-title.ts` 算一行显示的名字和悬停提示（放进领域的对话提示带日期）。旧的自建文件夹已搬进领域，本机旧键由 `legacy-folders.ts` 读出，`use-legacy-folders-import.ts` 在列表和顺序都读到以后发一次 `importFolders`，成功后旧键改名成 `xuegen.sidebar.folders.imported` 留着，失败下次启动再试。
- `use-sidebar-layout.ts`：`useSidebarLayout` 读 `<库>/wiki/canvases/sidebar.json`（`sidebar.read` / `sidebar.update`），监听库变化；由外壳传同一个渲染里算出的 `ready`（画布列表读完、`folders` 的 `domains` 到了、会话列表读完，读失败也算读完），到齐后按旧排序写一次 seed，之后出现新项写 insert 放最前面；`seed` / `insert` 都跳过已经归了科目的 `course:` 键；坏文件提示一句「侧栏的顺序文件坏了，已另存一份，顺序重新排过」；读失败不写半份顺序，写不进去本次按内存里固定的顺序走、只试一次。另有 `update(op)`：先按同一个纯函数改眼前的布局再排队一个一个发给主进程（所有 `sidebar.update` 串行），失败等排队的都结束、重读一次文件以文件为准并返回原因，写不进去时内存里也不生效，成功返回撤销函数（用 `replace` 带上写进去的布局和主进程返回的 `previous`（锁里改之前的样子），另一个窗口刚写的不丢）；回来的旧结果不盖掉后面的改动。文案「侧栏又有新改动，没撤回」「没改成：<原因>」在 `strings.ts`。`sidebar-closed.ts` 记本机收起状态 `xuegen.sidebar.areas.closed`，默认展开。`use-create-subject.ts` 的 `createIn` 还会把新科目 id 交给调用方放到指定领域最上面。

- `subject-trash.ts` / `folders-subjects.ts` / `canvas-list.ts`：科目回收站视图类型 `SubjectTrashView`；`useSidebarLayout` 另返回 `loaded`，供回收站里科目的确认框在布局没读到时先等。`use-create-subject.ts` 导出 `plainReason`（去掉脚本前缀），科目改名失败的提示共用。
