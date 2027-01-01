# Bear 皮肤（`skins/bear/`）

iA Writer / Bear 方向：只有一栏正文，侧栏收进右侧抽屉。设计依据是
`docs/desktop/skins/bear.md`；文档没写的行为照 Chicago。

- `index.ts`：`bearSkin` 模块（懒加载 `skin.css`），登记在 `skins/registry.ts`。
- `base.css`：变量、重置、基础件（按钮 / 胶囊 / 标签页 / 输入框 / 浮条 / 卡片，改基础件只改这里）。
- `skin.css`：各界面的排版与上下文样式，**不许再写按钮的尺寸、圆角、字号**。
- `motion.ts`：`MotionPreset`，用 `motion` 的 `animate()`；时长与曲线取自 `motion-tokens.ts`（与 `base.css` 的 `--dur-*`、`--ease-em` 一致）。
- `body-scale.ts`：字号档位 `[0.875, 1, 1.125, 1.25, 1.5]`（基准 16px）与最近档吸附。
- `content.tsx` / `hast-react.ts`：内容节点渲染（HAST → React）。Mermaid 图外面是 `bear-dgm` 卡片（类型、放大、存进概念页）；渲染与放大弹框在 `diagram-canvas.tsx` / `diagram-dialog.tsx`。
- `canvas-page*.ts(x)` / `canvas-page-undo.ts` / `material-node.tsx` / `material-sections.tsx` / `material-dialogs.tsx` / `canvas-material-*.ts(x)` / `canvas-lesson-node.tsx` / `canvas-answer-node.tsx` / `canvas-ask-box.tsx` / `canvas-selection-bar.tsx` / `canvas-think-answer.tsx`：画布页（笔记、资料卡与小节行、讲解卡与回答卡、答想一想、底部提问、选区浮条、回到原处、放资料菜单 / 拖放 / 弹框 / 占位卡、选中浮上 / 摊开一摞 / 整理与撤销过渡、画布讲课请求与卡片高度写回、⌘Z / ⇧⌘Z 撤回重做与底部提示）；空画布提示和 `needs-model` 的「让学根拆」跟讲课开关走，收起卡上的「制卡」、学习记录反馈单选和写失败「再试一次」跟课程进度开关走。
- `canvas-page-teach-plugins.ts`：把 `useCanvasPlugin` 的讲课 / 连线开关接到画布讲课 hook（关着时 `ahead` 传 false、`setTeachAhead` 同步已有请求、回复后 `prepare` 只看 `ahead`、按 `canLink` 决定发不发连线）。
- `canvas-plugins-menu.tsx`：右上角「插件」按钮与弹出卡（五个插件开关、没有科目时不列课程进度、只用画布把五个都关、恢复默认、流程与设定关着 autoLink 时自动连线显示成关并禁用、Esc 关面板焦点回按钮），行是普通可点行、开关是带 `aria-checked` 的 `.bear-switch` 按钮，开关只写画布的 `xuegen.plugins`；侧栏列表行菜单的「换成书籍学习 / 换成画布笔记」会清掉自己拨过的开关（提示条可撤销）；各功能用 `core/canvas/plugins-context.ts` 的 `useCanvasPlugin` 听开关。
- `canvas-base.test.tsx`：画布全关守卫（基础按钮清单、空画布 / 所有 kind / 科目画布逐卡逐线选文字收集可见控件、不发模型请求，并自检讲课打开会抓到清单外按钮）。
- `canvas-card-link.tsx` / `canvas-link-why.tsx` / `canvas-page-links.ts` / `canvas-page-node-cache.ts`：学根自己连线的界面：卡片标题栏小标、理由小卡与去看 / 删除撤销、连线到达重读与淡入、连线选择来源、卡片 props 复用缓存。
- `canvas-find-card.tsx` / `canvas-find-body.tsx` / `canvas-find-row.tsx` / `canvas-page-find.ts`：学根找资料的临时小卡（在找 / 结果 / 没找到 / 没密钥 / 没接上 / 失败、实测高度与列表滚动、拖动标题栏、放到小卡下面且不移动画面、放进来带上查到的标题并与 `flow` 连线、按 url / file 认已放进来、远看只显示份数）。
- `canvas-edge-spotlight.tsx`：看某条线时其余卡片和线变淡、这条线临时浮到卡片上面、固定后沿线的光点和终点卡的光圈（悬停 / 固定计时在 `core/canvas/edge-focus.ts`）。
- `canvas-page-tool-place.ts`：画布页选中卡和连线工具条的实测与摆位：量工具条、标题、右上角浮条和浮层矩形，卡不在可见区就收起，平移缩放停下后按 `core/canvas/node-tool-place.ts` 算一次。
- `canvas-concept-node.tsx` / `canvas-related-menu.tsx` / `canvas-page-concepts.ts` / `canvas-page-overlays.tsx` / `canvas-page-card-equal.ts` / `subject-canvas-action.tsx`：概念卡（现读概念页、收起固定高 260 定义最多 4 行、展开收起定义并去掉开头来源说明引用、写回 `open`、按章色条、看原书 / 那节课对话、缺页提示和拿掉、远看至少一行标题有余地再显示定义）、工具条里的相关知识点菜单（Esc 只关菜单、焦点回按钮）、资料小节「学过」与只在展开 / 收起时推开 / 收回，以及科目页「把学过的放到画布 / 打开画布 / 补上新学的 N 页」按钮。
- `slots.tsx`：消息级插槽。`shell.tsx` / `bar.tsx` / `menu.tsx`：外壳、标题栏、「⋯」菜单与右侧抽屉。`canvas-view-bar.ts`：把上课画布要放进标题栏的数字和动作发布给标题栏。抽屉只显示当前工具，不再有页签；技能与设置一律弹框。
- `view-mode-button.tsx` / `canvas-view-mode.ts` / `canvas-wheel.ts` / `canvas-view-drag-edge.ts` / `canvas-view-end-bar-offset.ts` / `canvas-page-canvas-setup.ts`：查看模式的眼睛按钮、上课画布查看开关与清除选中、查看时滚轮只上下走且不缩放、拖拽辅助、下课一行收起时按画布顶边变化反补视野与画布页接线拆出的 setup。
- `sidebar.tsx` / `sidebar-rail.tsx` / `sidebar-rail-area.tsx` / `sidebar-item.tsx` / `use-sidebar-entry-actions.ts` / `use-sidebar-entry-rename.ts` / `sidebar-list.tsx` / `sidebar-search-list.tsx` / `sidebar-areas.tsx` / `sidebar-area-head.tsx` / `sidebar-area-menu.tsx` / `sidebar-areas-dnd.ts` / `sidebar-suggestion.tsx` / `sidebar-list-row.tsx` / `sidebar-list-menu.tsx` / `sidebar-name-input.tsx` / `sidebar-subject-input.tsx` / `sidebar-new-menu.tsx` / `sidebar-folders.tsx` / `sidebar-more.ts` / `use-sidebar-area-drag.ts` / `use-sidebar-area-keys.ts` / `use-shell-sidebar-folders.ts` / `shell-sidebar.tsx` / `shell-sidebar-wiring.ts` / `shell-with-sidebar.tsx` / `side-icons.tsx`：总控改版的左侧栏——左边窄图标栏（宽 52：学根头像、今天 / 计划本 / 地图 / 书房 / 每日必做、收起时的搜索图标、收起时的画布图标和按领域显示的块（`groupSidebar` 分组：置顶一项一块，有置顶也有领域块时一条 24 宽 `--rule` 分隔线，每个领域一块照布局先后，空的或只剩置顶的不出现，未归类排最后写「…」；块上写去掉空白后的前两个字（`core/nav/rail-label.ts` 的 `railTileText`，用 `Intl.Segmenter`，空了写「…」）、12px 不换行，置顶块按类型底色、点了直接打开，领域块中性底色、`aria-label` 写「<领域名>，N 项」并念出今天有课 / 待答、选中不写 `aria-current`；点领域块在右边弹出 popover 宽 248 的列表（挂外层、自己滚），每项用现有行且不能拖，「⋯」照常能用、开着子菜单或改名不关列表、改名共用 `use-sidebar-entry-rename.ts`、移走或删掉最后一项自己关，键盘回车 / 空格打开、焦点进当前项或第一项、上下键走、Esc 关焦点回块上，点外面 / 同时点别的 / ⌘B 展开都关，开着列表不出悬停提示）、底部技能与设置；展开时不留空位，五个入口位置不变；按钮 36×36 只有图标，`@animate-ui/react` 的 tooltip 在右边出名字和角标，读屏名字一样，总控等你答或角标 warn 时图标右上角一个点，不能点的总控用 `aria-disabled` 仍能聚焦看名字）、右边面板（宽 248：搜索 + 一个「画布」标题和一个「＋」菜单（画布笔记、书籍学习、分隔线 + 领域）+ 第一次的照知识地图分层建领域建议 + 按领域分组的列表（置顶 → 各领域 → 未归类，行高 34、26×26 圆角 7 图标底块、选中 `--card` + `--shadow-1`、悬停 `--side-row-hover`、右边领域名小标签 / 待答 / 在忙 / 今天有课 / 多久以前或「⋯」、坏文件「打不开」；领域行高 30、16px 叠层图标、名字 600、收起写项数、悬停换成收起展开 / 更多 / 在这里新建；置顶和未归类 12px `--soft` 不能改名删拖；领域里缩进 10px、空领域写「空的，拖进来或点 ＋」；收起只记本机 `xuegen.sidebar.areas.closed`，收起的领域带蓝点、待答、在忙和选中；对话项用对话气泡）+ 往日总控 / 其他 / 回收站 + 周期行，展开整列 308；「学根」两字不显示），以及窄窗浮着时的收回接线与页面化外壳，在外层包住 `shell.tsx`；`use-shell-sidebar-folders.ts` 在外壳里读顺序、建领域并用布局先认领 `chat:` 对话；`shell-sidebar-wiring.ts` 接点科目行打开科目画布、科目资料菜单、当前科目高亮、顺序更新和外壳提示条。菜单都用 `dropdown-menu` 浮在列表外（每项有置顶 / 移到领域，领域有改名 / 上移 / 下移 / 删掉），拖动用 2px `--accent-9` 线或框标落点、靠近边缘自动滚、Esc 取消、只认自己的 MIME，键盘 ↑↓ / Option+↑↓ / ←→ / F2；画布行、领域和新建书籍学习共用 `sidebar-name-input.tsx`：出现就聚焦全选，回车保存、Esc 取消，输入法选字中的回车和 Esc 不算，一次编辑只结算一次；改名时图标、类型色、待答 / 在忙 / 蓝点和多久以前都留在原位，只把名字那一段换成输入框；旧自建文件夹由 `core/nav/legacy-folders.ts` 搬成同名领域。
- `nav-section.ts`：`NavSectionContext` / `showBlock`，决定总控面板某一页只画哪几块。
- `today-context.ts` / `tiles-context.ts`：侧栏页面共享的今日卡片与统计角标上下文。
- `shell-providers.tsx` / `use-keys-focus.ts`：外壳上下文提供与「去填密钥」打开的滚动请求。
- `composer.tsx` / `slash-menu.tsx` / `tool-dock.tsx`：输入区、`/` 菜单、工具条。工具条仅用于契约测试，抽屉已不再渲染标签条。
- `today-panel.tsx` 等 `*-panel.tsx` 与 `day-editor.tsx`：BE-2 完善前的最小可用版。
- `canvas-study-panel.tsx`：画布页右侧学习栏（术语 / 这节课 / 检查理解，默认收起成「学习栏」竖条，走 `StudySlotContext` 那一列），内容由 `core/canvas/canvas-study.ts` 现算；`canvas-page-study-offset.ts` 在画布宽度变化时用 `centerShift` 反补横向视野。
- `book-panel.tsx`：书的会话右栏（分段 | 要点），与 `study-panel.tsx` 共用外壳插槽与页签样式；`SideStudy` 在书与非书会话之间切换。
- `assets/`：`xuegen-head.png`（学根头像，侧栏与应用图标共用）；`bear-diagram-mono.woff2`（代码与字符图的半宽等宽字体，Iosevka 子集，SIL OFL 1.1，许可见 `OFL-Iosevka.txt`；由 `apps/desktop/scripts/make-bear-diagram-font.py` 生成）。
