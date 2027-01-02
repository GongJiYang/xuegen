# canvas — 画布数据层

画布文件（`.canvas`）在渲染进程的状态与读写：经 `core/client.ts` 的数据通道访问主进程，不含样式与界面。

| 文件 | 职责 |
|---|---|
| `patch-queue.ts` | 纯函数队列：补丁分类（忽略 `quiet`）、连续移动合并、文字补丁合并、失败补丁回队首、未发补丁重放；读画布回来前攒下的改动重放到刚读到的文档上。 |
| `held-patches.ts` | 先留着不写的补丁纯函数：打开后第一次量到的高度（节点在打开时就有且内容没变过）和只点选浮上的 `raiseNodes` 留在本地；判断一个补丁该不该留、把留着的补丁叠到重读后的新文档上但不改 `xuegen` 时间（#678）。 |
| `write-gate.ts` | 「先写完再发」的统一入口：`use-canvas-doc` 按画布登记写门，`sendAfterCanvasWrites` / `waitForCanvasWrites` 让讲课、提问、连线、找资料、拆目录、学这节、学完这些请求先等留着的画布改动写完再发；没有留着的改动时同步发（#678）。 |
| `use-canvases.ts` | 画布列表：加载、新建（可带 `type`）、移入回收站、恢复、改名、换类型（`changeType`：先读存着的 `type` 和 `plugins`，一次补丁把 `type` 设成新的、把登记过的 `plugins` 键发 `null`，不认识的键不碰，成功返回 `{ ok: true, undo }`（`undo` 把 `type` 和 `plugins` 恢复成换之前的样子，返回是否成功），失败返回 `{ ok: false, error }` 并记 `error`；`type` 已是目标且没拨过登记过的开关时不发补丁）；库变化时重读，失败保留旧列表并给 `error`。 |
| `canvas-study.ts` | 画布学习栏纯函数：只取 `xuegen.lesson` 等于在学课次的卡，按讲的顺序出术语（中英文合并去重、库里有的带英文定义、带第一次出现的卡 id）、这节课（按 `lessons[键].sections` 列讲课计划、讲过带卡 id 没讲为空、没对上原书的块、没有书按主题一块）和检查理解（每张带 `想一想` 的卡题目第一行、最近批改结果 还没答 / 对 / 再想想 与 n / m）。 |
| `study-strings.ts` | 画布学习栏新增文案：空时的说明、没对上原书的那句、检查理解三种状态。 |
| `study-store.ts` | 画布学习栏开合记在 localStorage 的 `xuegen.canvas.study.hidden`，默认收起，和旧上课的 `xuegen.pin.hidden` 分开。 |
| `undo-diff.ts` | 撤回重做改动列表：`diffStep` 只看补丁碰到的节点和连线（移动、颜色、文字、形状、连线、删节点带线和讲课进度、加笔记、放资料），宽高 / 浮上 / 展开收起 / 标题 / 插件不算；`label` / `text` 没有值和空字符串当同一个值，撤回写 `""`。 |
| `undo-step.ts` | 撤回重做纯函数：`revertStep` 按当前文档算撤回补丁，当前值不等于后值就跳过，新建笔记或资料已有 `xuegen.teach` 或有出去的 `flow` 线整步不做，放回收起卡要看那一课次还有 `finish`；几张卡一起撤回时同一条线只放回一次、另一头不在不放回，同一节讲解卡按原位置接着算进度，放回的资料以资料本身为准；`removeNodePatch` / `restoreNodePatch` 带着讲课进度删卡放回并与新进度合并；重做由撤回补丁前后再 `diffStep` 得到。 |
| `multi-select-patch.ts` | 多选补丁：`colorNodesPatch` 一起换色，颜色已经一样的节点不发、全都一样返回空补丁；换色撤回后每张回到原来的颜色；一起删用 `undo-teach.ts` 的 `removeNodesPatch`。 |
| `box-select.ts` | 框选纯函数：`boxBetween` 归一化起点终点（从右下往左上也行），`boxHitsCard` / `hitCardIds` 按有重叠就算（碰边、碰角、包住、在里面都算，没碰到不算），`mergeBoxSelection` 原来选的在前、新碰到的接上并去重，`screenRectToCanvas` / `canvasBoxToScreen` 在任意缩放和负坐标下换算屏幕与画布矩形。 |
| `box-hint.ts` | 画布框选提示计数：`localStorage` 的 `xuegen.canvas.boxHint` 记已展示次数（最多 3 次）和是否框选成功过，读写包 try/catch，坏值当没记过；所有画布共用一份。 |
| `undo-store.ts` | 画布撤回重做步骤的内存 store：按画布记 undo / redo 各最多 100 步，换画布回来还在，不写 localStorage 和文件；记新一步清空 redo；同一条笔记连着改字合成一步，改回原样不留空步；`sealSteps` 封住合并，撤回重做也封；每一步有 id，可按 id 取中间一步；`recordAddedNode` 按画布 id 记放资料加入了节点一步（`reused` 由调用方跳过）；留了测试用清空函数。 |
| `undo-teach.ts` | 讲课进度随删卡保存和放回：`captureStoredTeach` / `removeNodePatch` 删卡时从课次或资料进度里拿掉这张卡，`removeNodesPatch` 一次删多张（去重、忽略不在文档里的 id，同一节接着算不互相覆盖，资料本身也要删时不发 `setNodes`，一张时和 `removeNodePatch` 一样），`restoreNodePatch` 放回时和这期间新写的进度合在一起（不覆盖新卡）；`mergeTeachCard` 按原位置插回。 |
| `use-canvas-undo.ts` | 撤回重做接线：`applyStep` 应用补丁后按前后文档 `diffStep` 记一步；撤回和重做共用一条路，`revertStep` 补丁交给 `applyPatch` 后 `changed` 为 false 也报 `blocked`，成功才把反向改动记进另一侧；可按 id 撤回中间一步。 |
| `undo-shortcut.ts` | 撤回重做快捷键纯函数：`undoShortcutOf` 认 ⌘Z / Ctrl+Z 为撤回、加 Shift 为重做、带 Alt 不算、字母大小写都认；`isTextTarget` 判断焦点是否在 `input` / `textarea` / `select` / `[contenteditable]` 里（`contenteditable="false"` 不算）。 |
| `note-edit-store.ts` | 画布页正在改字的那张笔记：模块级内存，不落盘，同一时间最多一张；`startNoteEdit` / `stopNoteEdit` 改状态（给了 id 只在正是它时才停），`useNoteEditing` 用 `useSyncExternalStore`，开始或结束改字时只有相关的那张卡重画；画布页卸载、换画布、打开「查看」时清空。 |
| `use-canvas-doc.ts` | 单张画布：加载状态（idle / loading / ready / missing / error）、本地立即应用补丁（读回来之前的改动先攒着，读回来叠加上去再写回）、一次一个按顺序发送、文字补丁 500ms 防抖、失败停在队首可重试、换 id / 卸载 / pagehide 立刻 flush（打开后留着的高度和点选浮上丢掉不写）、旧画布回应按 ticket 丢弃、两次读交错回来只认后发的那次；打开画布不写文件，第一次量到的高度和只抬到最上的 `raiseNodes` 先留着只改眼前显示，下一次真的改动时按顺序一起写，重读时叠在新内容上不丢也不写，离开时丢掉；`reload()` 强制重读（放资料 / 拆目录成功后用）；注册 `write-gate` 让请求先等留着的写完（#678）。 |
| `doc-view.ts` | 翻译层纯函数：`docToState` 把文档转成 `CanvasState`；`actionToPatch` 把 `CanvasAction` 转成 `CanvasPatch`（含测量尺寸写回）；随机 `note:` / `edge:` id。 |
| `material-view.ts` | 资料卡纯函数：从节点读资料字段、按格式 / 页数 / 网址判断「书 / 论文 / 网页 / 文章」、节数与页数小字（单节 / `needs-model` / `no-text` 不写节数，网页写「网页」，PDF 只写页数）、三层小节分组、PDF 页码小字、占位卡标题。 |
| `material-placement.ts` | 资料落点排布纯函数：从目标点起先往右找空位，一行最多 4 份，放不下换行往下 560，最多找 40 个位置；所有放资料的路共用。 |
| `material-split-request.ts` | 渲染进程发 `material-split` 请求并等 `material-split-reply`（带超时）。 |
| `stack.ts` | 叠放纯函数：重叠 ≥ 较小卡 30% 连成一摞、顶卡、摊开排布（向右 24px、一行最多 4 张、避开别的卡整块下移）、小胶囊缩放补偿。 |
| `teach-view.ts` | 画布讲课纯函数：读讲解卡、按资料 + 小节找已有卡片与进度、卡片元数据（是否最新、是否讲完、页码）、骨架卡摆位。 |
| `plugins-context.ts` | 画布插件开关的 React context：`CanvasPluginsProvider` 按 `doc.xuegen`（`plugins`、`home`、存着的 `type`）用 `canvasPluginOn` 算五个结果并 `useMemo`，顺序是用户拨过的 → 存着的 `type` 默认（`note` 全关、`book` 全开）→ 没有 `type` 时老默认（课程进度看 `home`，其余看 `defaultOn`）；推出来的类型不参与，`useCanvasPlugin(id)` 读当前开关，没有 Provider 时课程进度为 `false`、其余四个为 `true`。 |
| `plugins-strings.ts` | 画布插件面板的全部文案：按钮、标题、说明、只用画布、恢复默认、自动连线被流程与设定关着的说明。 |
| `course-line.ts` | 课程进度那一行的纯函数：从 `subject.outline` 和 `course.today` 去掉停用 / 没有排期的课，选默认或用户选过的课程与课次，给出 `next` / `done` / `all-done`、日期说法（学了一半 / 今天 / 排在 MM-DD / 空）、主题与换一节的课程菜单（没学的 / 学过的分组，按日期再按 id，用 `compareText`）。 |
| `use-course-line.ts` | 课程进度取数：按科目和插件开关取 `subject.outline` 与 `course.today`，关着或没科目不发请求，刷新时保留旧的一行，失败给错误状态和 `reload`，记住用户选的课程 / 课次并在那节学完或不在排期里时回到默认。 |
| `teach-store.ts` | 画布讲课请求的模块级小 store：按画布 + 资料 + 小节记 pending / 骨架阶段 / 骨架等第几张（卡出现就收骨架） / 错误 / 最近回复，卸载不丢；回复到达后按 `ahead` 自动发 `prepare`（不看 `canLink`）；`setTeachAhead` 可同步当前画布的 `ahead`，`canLink` 回调决定回复后要不要发连线。 |
| `tidy.ts` | 整理纯函数：只推开有重叠的卡，没叠的不动，被推的卡之间和与没动的卡之间留 16px，确定且一定结束。 |
| `card-push.ts` | 转出 `shared/canvas-card-push.ts` 的推卡纯函数：同列（左边线 ± 8px）里下面、没被拖过、会被压到的讲解卡 / 回答卡 / 笔记 / 链接依次往下推并保持原间距；临时高度变化只算界面位移。 |
| `ask-view.ts` | 画布提问与回到原处的纯函数：按卡片种类取标题、笔记取前 12 字、沿回答卡来源找讲解卡、回到按钮标题截 16 字、判断矩形是否完全在视野外、回到按钮与工具条重叠时下移到的位置。 |
| `fold.ts` | 消息框收起的纯函数和 hook：只记「用户展开了没有」，按有字 / 学根问话 / `/` 菜单 / 报错算展开，处理画布点击、⌘J、Esc、换课换画布重置；不写 localStorage。 |
| `ask-store.ts` | 画布提问请求的模块级 store：骨架位置、pending / error、回复到达后的待处理节点、草稿 localStorage 读写；`canLink` 回调决定回复后要不要发连线。 |
| `find-strings.ts` | 画布「找资料」的全部文案：入口、小卡标题与副标题、在找 / 有结果 / 没找到 / 没密钥 / 没接上 / 失败、按钮与远看数量。 |
| `find-view.ts` | 画布「找资料」纯函数：小卡 key（画布 + 原卡，没有原卡整张画布共用）、条目小字拆分与拼接、`exclude` 收集、副标题选择、小卡摆位（右隔 24 或可见区中间，用 `placeMaterialPoints` 避开已有卡）、小卡最高高度、放进来的资料摆位（先小卡正下方再往下，最后退回往右 / 往下）、按 url / file 认已有资料节点。 |
| `find-store.ts` | 画布「找资料」的模块级 store：按画布 + 原卡记小卡位置与实测高度（没有原卡整张画布共用一张）、同一句话有结果只复用、换一句原位换结果并保留放进来记录、正在找时换一句旧请求作废、在找 / 结果 / 失败、再找几份与换成另一方向、停与收起、拖动位置、请求时的视野、每份按 url / file 记的放进来状态；不写画布文件。 |
| `find-transport.ts` | 画布「找资料」请求收发：按小卡 key 订阅回复、取消和重置订阅。 |
| `grade-store.ts` | 画布答题请求的模块级 store：按画布 + 卡片记 pending / 错误 / 最近结果，回复到达后通知重读。 |
| `link-store.ts` | 画布自动连线请求的模块级小 store：同一画布 + 卡片只发一次，回复带 `edgeId` 时记下到达并通知当前画布重读；没有等待状态和失败提示。 |
| `review-store.ts` | 画布对照原书请求的模块级 store：按画布 + 卡片记 pending / 失败 / 最近回复，回复到达后通知当前画布重读；`fix` 可带本地改之前快照供撤销；认领每张卡本次运行自动审过一次；离开画布清掉本地状态。 |
| `review-view.ts` | 画布对照原书纯函数：判断卡是否该审（带课次、有真实课本小节）、把 `xuegen.review` 和本地 pending / failed 合成界面要显示的状态。 |
| `finish-store.ts` | 「学完了」的模块级状态仓库：按画布 + 课次记 starting / writing / written / failed / undoing，负责停讲课、调 `course.finish`、写画布 `finish`、后台写、再试、撤销，以及重进时查记录状态接上后台写；外部请求全从 `deps` 进。 |
| `finish-deps.ts` | 「学完了」的真实请求接线：`course.finish` / `unfinish` / `recordStatus`、画布读写，以及 `canvas-finish` 请求按 `requestId` 配 `canvas-finish-reply`。 |
| `link-view.ts` | 画布自动连线纯函数：按卡找最新 `ai` 线、对面卡和条数，算另一张（卡片小标看对面、线上标签看 `fromNode`）、截 12 字标题，并转出理由小卡摆位函数。 |
| `why-place.ts` | 理由小卡摆位纯函数：线上中点先试上下、再试左右对齐空当两侧，避开曲线和两头卡、线上字（留 8px），都放不下按碰线点数和重叠面积兜底；平移缩放保持已选位置种类；小标锚点夹进可见区；按视图换算连线和标签取样矩形。 |
| `node-tool-place.ts` | 选中卡和连线工具条摆位纯函数：卡露出可见区宽不到 120 或高不到 60、线中点不在可见区时不出；左右按露出部分居中并夹进画布（留 8），上下依次试上方、下方、贴顶部那一行下面，避开标题、右上角浮条和其他浮层（找资料小卡除外）。 |
| `learning-store.ts` | 「正在学的那张」按画布记在 localStorage。 |
| `view-mode.ts` | 查看模式开没开只存这一处：上课画布与画布页分开记在 localStorage 的 `xuegen.canvas.viewMode.lesson` / `.page`，读写包 try/catch，坏值当没开，默认关；`useViewMode` 用 `useSyncExternalStore`；`useViewModeShortcut` 处理 ⌘L，焦点在输入框里也管用，有弹框或画布被 hidden 时不管，同类画布共用；`SHORTCUT_BLOCKERS` 导出给撤回快捷键共用一份。 |
| `page-far.ts` | 画布页远看纯函数：按实际卡片宽高给讲解卡、回答卡、资料卡、概念卡算标题与正文行数。 |
| `concept-view.ts` | 概念卡纯函数：元信息（小节 · 课次 · 页码；课次最多显示 12 字，全文进 `title`）、当前页定义 / 正文（展开正文去掉开头只有来源说明的 `[[courses/…]]` 引用块，提问用的原文不变）/ `[[…]]` 链接解析、相关概念匹配（只列本画布上的卡）、按章分组轮流 `1..4` 色号、资料小节到概念卡的对应、资料卡信息、有日期时按同一天同一门课找会话（同一天多次用课次区分，分不出用最近一次，日期对不上不显示）、日期为空才按课程 + 课次找最近一次。 |
| `concept-strings.ts` | 概念卡与科目页画布按钮的全部文案（元信息、展开 / 收起、看原书、看那节课的对话、缺页、相关 N、学过、放好了 / 补上了 / 正在放…）。 |
| `related-menu-place.ts` | 相关知识点菜单摆位纯函数：贴着按钮打开，上下按余量选边，左右和上下都夹在画布里。 |
| `use-subject-canvas.ts` | 按科目打开画布：列表里已有这科 `home: true` 的直接打开；没有就发 `canvas.openSubject`、成功后刷新列表再打开（`created: true` 看全部，其余不动视野）；等的时候同一科连点不重复发，点别的科目 / 画布 / 页后晚到结果丢弃；失败用外壳提示条写「这科的画布打不开：<原因>」，再点能重试。 |
| `use-course-canvas.ts` | 科目页画布预览与生成：读 `canvas.fromCoursePreview`，`place()` 调 `canvas.fromCourse`（防连点、写失败原因），成功通知外壳打开画布、看全部、提示并刷新侧栏列表；库变化时重读预览。 |
