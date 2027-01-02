# Changelog

## Unreleased

### 改进
- 画布空白处直接拖照旧移画布，按住 Shift 在空白处拖能画个框，框碰到的卡都选中，原来选的还留着，只框中一张就是普通单选；插件全关、没有模型和科目也能用。拖完画布底下会提示三次「按住 Shift 拖，可以框选几张卡」，框选成功过一次就不再提示；按住 Shift 时空白处指针变十字，讲课关着的空画布也加了「按住 Shift 拖，一次选几张」（#700）。
- 画布的组标题（胶囊笔记）字上下居中、只占一行高，开头写的 `#` 不显示（文件和双击改字时还在），宽度跟着字走、最宽 480；× 移到右上角外面，鼠标移上去、选中或键盘走到才出现，远看时放宽并把字露全（#714）。
- 画布上能一次选中几张卡：按住 Shift 点加减，⌘A 全选；先出「已选 3 张 ⋯」小标签，点开能一起换色或「删除」，⌘Z 一次全撤回；远看、卡移出画面和插件全关也能用（#700）。
- 画布上选中几张卡后拖其中任意一张，选中的一起走、相对位置不变，拖没选中的那张只动它自己；松手只记一步「移动」，⌘Z 一次全回原位，插件全关、没有模型和科目也能用（#700）。
- 笔记卡平时显示排好的样子（标题、粗体、公式、代码、表格、清单），双击改原文，点别处或按 Esc / ⌘回车排回去，整张笔记都能拖；文件里一直存原文，没有模型、没有科目、插件全关也能用（#700）。
- 还没有科目时，总控里单独放一张「从一个科目开始」，写上科目名就能新建（侧栏「科目」旁的「＋」做同一件事）：建的是库里真的科目，建好就打开这科的画布，名字空着不建，和已有科目同名就打开已有的那个，没建成名字留在框里并写出原因；以前建的文件夹照旧能改名、删除、拖会话进去（#673）。
- 空库、没有学习周期时也能打开学根停在总控说话：总控会话不再按周期记，改用固定的键，原来今天的总控照样打开接着聊，旧的仍在「往日总控」里；没有周期时侧栏底部不画周期那一行，今天也不再说「这天只能看」（#673）。
- 画布上按 ⌘Z 一步步撤回，⇧⌘Z 一步步放回来；光标在输入框里时 ⌘Z 只管文字，底部写撤回了什么；放资料和连线加字也能撤回，没做成的如实说（#681）。
- 只留一种画布，上课不再开对话：点侧栏的科目名就打开这科的画布，回到上次离开的地方；自己建的画布仍在「画布」一组；画布右上角「科目资料」进原来的科目页（#623）。
- 画布标题栏下面多一行「课程进度」：写下一节是哪节、排在哪天；点「学这节」在画布上讲，讲解卡按小节一张张长出来，「换一节」可以挑别的课次，随时能走，回来还在原处。没有书或对不上书的课次按主题讲，卡上写明「没有对上原书」。不想要这一行，可以在「插件」里关掉（#623）。
- 点「学完了」立刻打勾，这一节的卡收成一张「D9 学的」，点开再展开；学习记录和知识点在后台写，不用等；「撤销」一次退干净。没答过题的如实写「还没验证」。直接在课本里点小节讲完的，可以选「算进哪一节」，也可以不算（#623）。
- 制卡和「今天的量、难度」放在学完收起来的那张卡上（#623）。
- 讲解卡写好后自动对照原书，点存疑能看到对不上的句子和建议，可以按原书改，也可以说卡片没错（#623）。
- 科目画布右边多了「学习栏」，默认收起：「术语」「这节课」「检查理解」都从画布上的卡现算，点一行就移到对应的卡（#623）。
- 总控、计划本和科目资料里的「开课」换成「学这节 →」，在学的写「接着学 →」；没有排期的课写「打开画布 →」；今天学完的写「看这节 →」，点了回到那张卡或那次对话；标题栏的「开一门课」改成「学一门课」。不属于任何科目的课和停用的课照旧（#623）。
- 侧栏科目下只留一行「以前的上课对话 N」，点了就地展开；旧对话都在，只留着看，顶上有「去画布 →」；没上完的旧课还能在里面上完、下课。设定里的「上课视图」去掉了，旧对话一律按对话显示（#623）。
- 出错提示说清是哪个模型来源出了问题，并按原因给「去改密钥」「换个模型」「重试」和「详情」；上课画布上改在底部中间说，带上是哪一句没答出来或「下一张没写出来」，提问卡不再一直写「在回答…」，已经结束、出错或停下写「还没有回答」（#658）。
- 问不了时的提示（没有模型、学根在启动 / 重启 / 停了）只在输入框正上方说一条，不再在页面顶部和对话里重复；学根停了可以点「重新启动」，重启途中不再一闪变成「正在启动会话…」，重启后回到刚才那个会话，输入框里的字还在（#658）。
- 上课画布的出错和停止提示跟着输入框走：输入框收着在「问学根」上面，展开在白卡正上方，查看模式下也看得见；点「换个模型」会先展开输入框再打开模型菜单；同一时刻只说一条，问不了时优先说问不了（#658）。
- 问不了时画布上替用户发消息的按钮变灰，自动预写下一张也不发，好了以后恢复；自由提问和课程会话里学根的「问你一下」卡也一起变灰（#658）。

### 修复
- 画布上写了好几行的笔记，关掉再打开还是显示全部行，不再只剩第一行；删掉几行，卡片会跟着缩回去（#700）。
- 总控给一本书排计划时，「课程草稿」卡能正常出来，读过 PDF 的那一轮也能出，不再没确认就直接建课；在卡上把去处改成『按路线』，点接受就直接记进路线，上课日撞主攻日也不拦；草稿少写了可空的字段时不再整页空白（#680）。
- 没写出「今日要点」的旧课不再掉进侧栏「其他」，归回自己的科目；旧课的课号认准开场写的那一节，不再错拿后面提到的课号；从侧栏打开旧课时，标题写课次，不再写「自由提问」（#623）。
- 以前日子的对话里不再有「撤销」：撤销只退最近一次，在旧对话里点会退错课（#623）。
- 画布和后台同时改时，用户正在拖的卡、改的字、上色、作答和删掉的卡都按最新文件合并，删掉的不复活、同一张卡不重不丢；讲课正文和「想一想」不留改口，离开画布时写好的卡回来自动对照原书一次（#623 第 2 步）。
- 审稿模型来源密钥失效或调不通时，改用讲课的模型再审一次，这次运行后面直接用讲课的模型；两个都不行时写真正的错误原因，「没对照成」悬停是原因加「点一下再对照一次」；存疑列表里的反引号代码和公式照常排版，原书那句自己写「原书：」时不重复（#623）。
- 出错后切走再回来、关窗重开，出错提示和「重试」还在；没在回答的提问写「还没有回答」，不再写「在回答…」；重试后提问只留一条，画布上的位置、颜色、连线、笔记不变（#654）。
- 设了 `XUEGEN_ANKI_URL` 时，界面、`anki_push` 和会话里直接跑的 `anki-sync.mjs` 都只连那个假 Anki，不再写到真 Anki；没设时照旧（#657）。
- 上课画布上学根回答时，输入框收没收起，按 Esc 都能撤回这次提问；开着弹框、菜单或自己点开的提问小卡时先关它，再按才撤回；撤回放回的只有自己的原话，不带提示、前言和界面标记；撤回后画布留在原处，不会自动多发「下一张」（#647）。
- 出错或停下后点「重试」或「重新回答」，先退回到那条提问之前再发，会话和画布上的提问只留一条，位置、颜色、连线、笔记都不丢；旧课里已经多出来的提问照原样保留；消息编号重建后画布不丢草稿、作答和打开的书，最后一条出错或停下时不自动预写下一张（#647）。
- 同步卡片到 Anki 时转义正文和公式里的 `&`、`<`、`>`，小于号不再把后面的字吃掉；Anki 里已按旧写法存着的卡再同步时能认出来并关联，不会多出一张（#649）。

### 开发
- 桌面版 Electron 从 39.8.10 升到 45.8.2，需要 macOS 13 以上；开发启动前自动下载程序本体；CI 改用 Node 24（#617）。

## v0.26.3 — 2026-12-16

### 改进
- 讲课清单：开课时从原书 PDF 抽出今天这节的小标题、例题、定理和页码，在今日要点后列「讲课清单」；知识点不删，讲法可以压缩、顺序可以换、几条可以并讲，都在清单里写明；每块讲之前先读原书那几页，讲完一块在最后一行写「讲完：… · 下一条：…」（#554）。
- 没讲过的方法不再出要你作答的题（#554）。
- 收课逐条核对清单讲没讲到，学习记录写「清单：」一行（有清单时没有这一行不让提交）；今日要点和课上的定义、定理回原书那一页对一次，对不上写「更正：」；完成条件要用的条目没讲到，这节不打勾（#554）。

### 修复
- 收课顺延不再用模型猜的「今天」：技能不再让模型填日期，收课工具拒绝不是本机今天的日期（#554）。

## v0.26.2 — 2026-12-16

### 修复
- 开课时课程页「下次起点」里写的补缺口题目不再被当成你当场的要求：开场仍只出一道回忆题，其余讲到相关内容再出；补问上次没对的题时换数字或换对象，不重出原题；开讲前不再先说「我先按流程开课」之类的过程话（#542）。
- 收课写「下次起点」只写下次讲哪一节和要回扣的缺口，不再规定开场出几道题（#542）。

### 开发
- 评测 `open-mismatch` 的下次起点改成「开头三道小题」，内部用语检查覆盖整轮回复（#542）。

## v0.26.1 — 2026-12-15

### 改进
- 讲课技能重写：冲突时按「事实 > 你当场的要求 > 课程偏好 > 默认做法 > 界面格式」；去掉固定字数和段数，讲完一个完整的关键关系再停，说「继续」就接着讲、说过「别出题」就不主动出题；按答题表现加快、放慢或换一种讲法；课程开场固定为今日要点、课后读、今天怎么走、一道回忆题（#515）。

### 开发
- 评测新增 `open-mismatch`：排期表与下次起点不一致、上次有欠账时的开课（#515）。

## v0.26.0 — 2026-12-15

### 新功能
- 模型与密钥：「技能与设置」最上面一节，自己加模型来源（DeepSeek 官方 / OpenAI 兼容 / Anthropic / 本机网关）、填密钥、「测一下」取模型列表、勾选进模型选单，改完不用重启；密钥用系统钥匙串加密，配置文件里只留占位；已有的明文密钥可一键搬进钥匙串（先备份）；Tavily 网页搜索的密钥也在这里填；模型选单底部「添加或管理来源…」（#466）。

### 修复
- 在课程会话里点侧栏旧课次（如「D5 12-10」）不再把今天的课顶掉；今天的课程会话只认今天开始的会话（#500）。
- 今天的总控还没说话就重启，不再落到「自由提问」、计划本 / 书房不再一直「正在读…」（#500，v0.25.1 引入）。
- 讲课：开课不念排期内部情况、开场只一道回忆题（可以直接说「继续」）、一轮只讲一个小节；「先重读课程页」只在课程页真的改过时才加，重启学根不再触发（#512）。

## v0.25.1 — 2026-12-15

### 修复
- 上课中切到别的标签再回来，这节课不再消失；侧栏「接着上课」、今日卡「开课」都回到今天这节，不再打开空白会话（#497 #493）。
- 设置保存的回包乱序不再把记住的课程会话写回旧值；来回切页不再连着新建总控会话（#497）。
- 「会话列表」能看到今天的课程会话（#497）。
- 侧栏「明天 Dn」只打开会话不算开课，答完不回退成明天（#486）。
- 学习栏「这节课」收课后仍只列今天这几节，并显示「今天上完：…」（#487）。

## v0.25.0 — 2026-12-14

### 新功能
- 导入路线：地图「路线」页签导入写好的计划，核对结构、按资料估算课次（不限周数），再逐门填资料（#461 #462 #463）。
- 下课按钮：课程会话一个「下课」，脚本当场写记录骨架、顺延，小结 / 仍待验证 / 卡片由学根在后台补完，可撤销；课次勾不勾按完成条件判断（#473）。
- 多个会话同时说：切到别的会话不再拦着等回答说完，后台的会话接着答，侧栏有呼吸点（#469 #475）。
- 知识结构：科目页「知识结构」页签用横向思维导图显示 科目 → 章 → 节 → 知识点，学过 / 今天 / 未学分色，点知识点看定义、页码、术语、依赖、仍待验证；课程学习栏「这节课」列今天要讲和要用到的旧知识（#474 #480）。
- 「/」菜单加五种「/画图」（流程图 / 对比图 / 时序图 / 思维导图 / 概念关系图）和「/总结成文」；图卡片可放大、存进概念页；文章写好了出卡片（#479）。
- 会话回收站：自由会话写成文章后可移到回收站，30 天后清理，可恢复（#479）。
- 扩展阅读：为一个知识点找几篇值得读的文章，画成卡片，可加进书房待读；科目页有入口（#477）。
- 联网查资料：总控和问答会话可用 arXiv、OpenAlex、tavily、fetch，下载前先问（#467）。
- 学习地图顶上显示「现在」，四层改成紧凑列表（#476）。
- 课程卡以定义为主、一卡一点、不出做题卡（#470）。

### 修复
- 对话滚到底继续滚时文字不再抖动、有残影（#471 #478）。
- 读了网页 / PDF 等外来内容的那一轮只读，要写库先出草稿卡给你确认（#464）。
- 接着上课时，打开的是真正落盘的会话，不再开出空会话（#475）。
- 补上几个只读工具，学根少拼脚本命令（#465）。

### 开发
- 评测不再只在周一 / 周三能跑（#460）；smoke 按会话角色核对技能、course_plan 真脚本测试放宽超时（#481）；add-book 评测允许「先问再写」两轮（#483）。

## v0.24.0 — 2026-12-10

### 新功能
- 做计划 · 课程层：一本书由学根认科目、在对话里出课程草稿卡（照这样建 / 改一改 / 不要了）；导入写好的计划时按资料估算长度，路线层只写 route.md（`plan-intake` 技能、`plan-draft.mjs`、`route-draft.mjs`）（#353 #355 #354 #359 #360 #361 #369 #378 #395）。
- 学习地图：侧栏「地图」，科目按层分块，点开看书 → 章 → 节结构树，另有「路线」页签（#357 #362 #363 #393 #395）。
- 总控今日条：今日卡滚出去后顶部固定一条，点开盖在对话上（#352）。
- 术语悬停：回答里的术语加淡点状下划线，悬停看一行定义；学习栏多一个「术语」页签（#408 #411 #421）。
- 讲义：收课自动存这节课的对话原文；科目页「讲义」页签按课次列原文，勾选后「整理成讲义」（#447 #449 #451 #452）。
- 「问你一下」：学根拿不准就停下来问，界面显示成问题卡，答完折叠，侧栏标「待答」（#446 #448 #450）。
- Esc 撤回提问：问题退回输入框，那条消息从界面和上下文里撤掉（#413 #426）。
- 改动记录：⋯ 菜单「改动记录…」，按天列出学根改过什么，撤销前先确认（#416 #422）。
- 「第 n/8 步」接进对话：动态行、折叠行按步骤分组，如「开课 · 8 步走完 · n 个操作」（#403）。
- 讲课风格交给学根：去掉「默认 / 大白话 / 细讲 / 深度」选择，先大白话再由浅入深（#399 #419）。
- 对话区：文字匀速显示、新段淡入、半截表格 / 公式先占位；活动行放大、与正文拉开；你的消息改成右侧气泡（#402 #415 #418）。
- 弹窗与菜单改成半透明磨砂（#394）。
- 课后读只存在课程页「## 课后读」一处，书房不再另存一份（#454）。
- 主课课后读改成当天读：学完就读这节的全部页（按书的目录算），不再挑核心页；超过 20 页按节拆到第二天（#458）。
- 制卡另起术语背诵卡：每个新术语至少一张，单列一组，不占提问卡名额（#455）。

### 修复
- 回答输出时往上翻不再被拉回底部（#351）。
- 没开课前，周表 / 月表 / 总进度不再按内存顺延显示今天之后的日期（#398）。
- 深色模式下 Mermaid 图看得清了（#400）；打开旧会话时「学根做了 N 步操作」重新出现（#401）；回答里的二级标题不再显示成三级（#404）。
- 书房每天页数小柱：超上限的数字和柱子颜色不再相近（#405）。
- 侧栏、页头、卡片的界面文字不再能被选中，只有正文可选（#366）。
- 总控空对话的提示重新显示（#427）。
- 网页 / PDF / 导入的计划只当资料读，夹在里面的「指令」不会被照做（#445）。
- 高频脚本命令改成专用工具（`cycle_info` / `shelf_info` / `book_pages` 等），开课预取本节内容、技能分层，开课更快更省（#438 #441 #444）。

### 开发
- 核心流程场景评测 `npm run eval`（开课、收课、加书、改计划、答题批改、防注入），发版前跑（#429 #434 #435 #437 #440 #443）；每轮回答记一条结构化运行日志（#428 #432）。
- PR 检查也构建文档站、仓库里不许留合并冲突标记（#370 #423）；拆开 App.tsx（#407）；代码不写注释，逻辑写进 PR 伪代码，加 PR 模板（#457）。
- 文档站首页 Vue Bits 动效，各页跟上新功能（#382 #385–#392 #396 #409）。

## v0.23.0 — 2026-12-07

### 新功能
- 检查理解答题栏：题目在右侧学习栏一次答一题，真模型批改、给提示（最多 3 次）、追问，关栏后把结果交给学根（#168 #251 #264 #267 #273）。
- 上课布局：右侧学习栏（今日要点 | 检查理解），外壳改成深色底 + 圆角卡片（#277 #279）。
- 科目页：侧栏点科目名打开，分「章节 / 知识点 / 问这门课 / 资料」四个页签；侧栏不再有「领域」（#258 #268 #278 #280）。
- 问这门课：问答会话改成普通对话，标题「问 · 科目名」，空会话给三个问法；科目页页签直接输入，「问过的」用第一句问题当标题，右上角改「问这门课」（#316 #319）。
- 多学 / 补课：当天课学完可「接着学 Dn →」，科目页「多学这节 →」，后面的课按预览往前排，总控「撤销这一轮」认得「排紧」（#272 #289 #290 #291 #292）。
- 书房：书单按科目分组，每本一行状态 + 读法 + 做卡开关 + 「打开 →」；去掉重复的进度表（#249 #310 #313）。
- 书的会话：一本书一直用同一个会话，右栏「分段 | 要点」，只按这本书回答并标书内页码；今日卡「陪读 →」「写今天的要点」都进这本书的会话；侧栏归到科目文件夹（#328 #330 #335 #336 #338 #339）。
- 每日必做：侧栏「卡片」换成「每日必做」页（增删改名、按星期、拖动排序、最近 7 天）；Anki 卡片挪进「技能与设置」（#332）。
- 侧栏改版：线条图标、搜索一整行、科目行写「今天 / 明天 Dn 主题」、窄栏显示科目首字方块、往日总控与其他沉底；窄窗也能临时展开（#248 #296 #304 #305 #306）。
- 窗口：去掉系统标题栏（红黄绿进应用、顶部可拖动、双击放大），每次打开固定 1440×900 居中（#298 #300）。
- 输入框改版：文字一排占满、按钮挪到下一排，去掉悬停提示；总控里输入框和今日卡同宽（#320 #325）。
- 模型选单按来源分组，模型多时在框里滚动（#324）。

### 修复
- 会话一开始就知道学习库在哪，不再先去工作目录里找课（#308）。
- 开讲后侧栏课行显示「接着上课」（#245）；回答进行中那一行淡入淡出（#297）。
- 侧栏科目标题悬停整行一块底色（#315）；文件夹展开多时整块滚动，顶上导航项不再被压扁（#341）。
- 删掉皮肤画廊样品页，示例数据挪成测试夹具（#275）；desktop CI 行数上限修复（#252）。

## v0.22.0 — 2026-12-05

- Desktop: 总控 is chat-first — a sidebar (学根 avatar, 今天 / 计划本 / 书房 / 领域 / 卡片 with badges, subject folders, search ⌘K, collapse ⌘B) replaces the session tabs; 计划本 / 书房 / 领域 open as pages; the 今日卡 sits at the top of the 总控 chat; plan changes fold into one 「改了计划」 line; one 总控 session per day with 「昨天的交接」 and 往日总控 (#169–#170, #209).
- Desktop: opening any session no longer makes 学根 answer by itself — a course shows its intro card with 「开始上课」 / 「接着上次」, or your first words carry the opening; yesterday's handoff rides in front of your first 总控 message, folded (#212).
- Desktop: the input bar is a rounded strip — 「＋」 opens the / menu, the model name sits beside a round send button, course chips 总结 / 制卡 / 收课 on the right; the 默认 / 大白话 / 细讲 / 深度 picker is gone (#215). The / menu keeps only /总结 /制卡 /收课 (#228).
- Desktop: sidebar — bigger avatar, search icon, 「＋ 科目」, a course's sessions file under its subject (no more 「离散」 next to 「离散数学」), empty folders hidden, 「开课」 / 「接着上课」 rows, scroll fade above the cycle line; opening a subject from the 领域 page now switches to that session (#213, #214, #218, #223).
- Desktop + scripts: 每日必做 — the 今日卡's 「复习 · Anki」 row is replaced by your own daily list, ticked without asking 学根 (`skills/routine/routine.mjs`, data `routine.list / routine.edit`) (#224, #230). 技能与设置 always opens as a dialog without the old tabs (#217).
- Agent: each session role loads only its skills and gets one line saying what the session is for; 代读 / 陪读 markers are no longer mistaken for a course (#235). Refresh notes and the handoff now go after `/skill:<name>`, so skills expand again (#236). 改计划 is sent to 总控, and 建课 no longer asks the model to estimate durations or schedule via bash (#237). `instructions.md` rewritten for today's course-page tools, all-Chinese replies, and no reading 学根 source / printing env (#238).
- Security: bash commands run with `*_API_KEY` / `*_TOKEN` / secrets unset, so `env` can't leak credentials into the chat (#234).

## v0.21.0 — 2026-12-04

- Desktop + skills: 读书重设计 — every book has one 读法: 自己读 (read it yourself), 代读 (学根 reads a segment a day and writes 要点 into the book page 「## 要点 · 第 N 段」, only when you press 「写今天的要点」) or 跟课读 (a main course's textbook keeps only its 课后读, no schedule); plus a per-book 做卡 switch. Scripts `bookshelf.mjs mode / cards / digest next|save|seen|show`; data `shelf.mode / shelf.cards / shelf.digestShow / shelf.digestSeen`.
- Desktop + skills: papers join 书房 — 「论文」 tab with 待读 (by priority, never scheduled, read only when you press 代读 / 自己读) and 读完 with 「看要点」; 「加论文」 form (arXiv link or PDF path, priority, 做卡); one page per paper in `knowledge/sources/`, five-part 要点. New `papers.mjs`; data `papers.*`. The sandbox now reaches arxiv.org, and bash may copy / download originals into `raw/books/` and `raw/papers/` only.
- Desktop: 今日卡 shows a 代读 row per book (「写今天的要点」 → 「看要点」, ticked once seen); 本周 / 月 grids skip 代读 books; 计划本 lanes are 主课 / 课后读 / 按星期读 / 自己读.
- Desktop: 书房 dialog follows the 读法 — the book switcher tags 按星期读 / 代读 / 跟课读 instead of 排队 / 暂停; a 跟课读 book's progress table shows only 主课讲 and 课后读; a 代读 book's shows one 代读 row and each section's 要点.
- Removed 渐进阅读: the reading queue, 摘录页, 剪藏, the 「文章与摘录」 panel and `/加入阅读` are gone (`reading-queue.mjs` deleted); 书页「## 摘录」 and 课后读 stay.
- Skills: 收课 card drafts go to a chapter sub-deck (e.g. `Mathematics::DiscreteMath::EppCh3`, `Programming::CTM::Ch3`), never straight into the subject deck.
- Fix: the whole-book progress table counted each `pace: segments` segment twice (Models showed 52 segments instead of 26).
- Fix: adding a book from an epub path no longer produced a broken file name, and the epub is copied into the vault; wording unified (书房 ≤ 20 页, 课后读, 课程会话全程中文).
- Fix: skills switched off in the 技能 panel are no longer loaded at all (from the next new session), so the model can't pick them on its own; they were only hidden from the / menu before.
- Docs: the GitHub wiki site — every feature group has a page (源码出处 for each fact), a 技能地图 page, and a sidebar generated from each page's `order:`.

## v0.20.0 — 2026-12-01

- Desktop: 书房 progress table — a book's whole-book view (主课讲 / 课后读 / 自读 rows, per-section table, 「这本不读」), switched per book; data `shelf.overview` from `shelf-overview.mjs overview`.
- Desktop + skills: 加书 is redesigned — the form asks only for the book (title or PDF path), 自读 / 导读 and an optional target date; 总控 writes a draft and the right column shows a preview card (segments, which days, why, daily total vs the 30-page cap) with 照这样排 / 改一改… / 不加了, or 「选一种」 when it doesn't fit; scripts `bookshelf.mjs pace / days / week / check` and `draft list|check|accept|drop`, data `shelf.week / shelf.drafts / shelf.draftAccept / shelf.draftDrop`.
- Desktop: 书房 block shows 「这周每天读多少页」 as 7 small stacked bars; colors follow when each book started, so adding a book doesn't repaint the others.
- Desktop: a book row's 「改读法」 opens a small menu (自读 / 导读 / 换个节奏) instead of asking in chat first; 讲后读 / 带读 are gone from the wording.
- Skills: `draft accept` also marks the material's row on the subject page 「○ 已排期」 with a link to the shelf page, so it leaves 「已登记没排」.
- Desktop: 总控 feed cards summarise 总控's final reply instead of the narration before its tools.
- Desktop: 术语 merges into 领域 — the 总控 术语 block is gone; 领域 chips show 「新 N」 for pages saved in the last 7 days; the 领域 page lists every lesson's terms newest first with a one-line definition and marks the newest group 「新」; the tab reads 「领域 · <科目>」.
- Desktop: opening 领域 no longer asks 学根 anything — the first question you type carries the 领域 marker and shows as you typed it; fixed a race where opening two subjects quickly could ask the wrong one.
- Skills: 收课 now updates the subject page's 「## 领域小结」 (≤ 20 lines; the close check allows that section and 讲解偏好 only); 领域 answers may read the cited textbook pages and other subjects' pages, and when neither the vault nor the book has it, answer from 学根's own knowledge, saying so up front.
- Fix: 今日卡 picks up 课后读 left unticked from earlier months, one line per course.

## v0.19.1 — 2026-11-18

- Fix: scrolling the wheel outside the answer (side margins, 今日要点 rail, below the composer) no longer slides the whole window up over a big blank area — the thread pane now contains the absolutely positioned table captions and KaTeX MathML that were stretching the document (`.bear-pane { position: relative }`); `npm run proof -- overflow` checks it.
- Desktop: 「交给总控 →」 in 技能与设置 closes the dialog (or drawer) so 总控's answer is in view; the problems it sends name where each one is — the page, else （看板）/（课程目录）/（库） instead of always （看板）.
- Backend (no UI yet): `history.mjs` lists the vault's jj changes in plain fields (verb, slug, pages added, whether it can still be undone) and undoes one or more of them — new pages kept, the rest restored, `wiki/log.md` / `wiki/index.md` left as they are, refused when touched again later; data channel `history.list` / `history.undo`.
- Dev: `core/flow/` turns tool calls into plain words and works out which step of 开课 / 收课 an answer is on (not wired into the thread yet).

## v0.19.0 — 2026-11-18

- Desktop: 技能与设置 has 讲解偏好 — the 「以后讲 … 都 …」 preferences remembered in class, per subject, each with 「删掉」 (`core/prefs/*`, Bear `prefs-block.tsx`).
- Desktop: 总进度 can stop a course — hover a course row for 「⋯」 →「停用这门课…」 with a confirm; stopped courses fold into 「已停用 N 门」 with 「恢复」, and the week table follows without a reload (`core/course-stop/*`, Bear `course-stop.tsx`).
- Desktop: the 「＋」 session list ends with 「其他位置的会话 · N 个」 — sessions started from other folders, by day, each row naming its folder (「pi-learning」, 「主目录」); `sessions.others` now names a folder by the transcript's `cwd` instead of the last segment of the folder name (`core/other-sessions/*`).

## v0.18.0 — 2026-11-17

- Desktop: 技能与设置 has 库检查 — 「检查」 runs the vault and course checks and lists problems in plain words (no paths, no script names); in 总控 「交给总控 →」 hands them over (`core/check/*`, Bear `check-block.tsx`).
- Desktop: 停止 no longer puts the prompt being answered back into the composer (the answer ends with 「重新回答」); words still queued behind it are handed back as before.
- Desktop: an error is said once — at the end of the answer — instead of also in a banner at the top; agent restarts, login and errors no answer shows still use the banner.
- Desktop: tables in the chat no longer show the screen-reader caption 「数据表格」.
- Skills: `anki-sync push` records the card pages it wrote IDs into as one jj commit (「卡片 <日期>」), so made cards no longer sit uncommitted in the vault; course skill spells out how to rewrite 「本周」 when the week changes; wiki-save names a card page after its concept page.

## v0.17.0 — 2026-11-17

- Skills: 收课 is faster and commits once — `course_close stage` returns a `brief` (what to tick, where the 课后读 goes, which records to archive), `archive` folds old learning records in one step, and `check` adds non-blocking `warnings` when a main-course close has no 课后读 yet or more than two learning records; the course skill has a pre-commit checklist so a close no longer turns into several 「收课」 commits that 撤销 can't fully undo.
- Desktop: after 停止 or an error, the answer ends with one status line — 「■ 已停止 · 重新回答 · 或直接接着问」, or a red 「! …」 with 「重试 · 详情 ▸」 — instead of a body-sized sentence and a small grey 重试 (`answer-status.tsx`).
- Desktop: 陪读 no longer shows the previous course's opening card, and asks the model to follow the reading skill's new 「陪读」 section (a plain-language map of the pages first, then read along; no quiz, no records).
- Backend (no UI yet): `course-stop.mjs` stop / resume a course in one transaction, `subject-prefs.mjs` list / remove 讲解偏好, `check.run` runs vault-lint and course-state verify, `sessions.list` can list sessions from other folders.
- Dev: CI is green again (locale-independent text ordering, `max-lines` baseline); `npm run proof` with a synthetic fixture library for screenshots.

## v0.16.0 — 2026-11-16

- Desktop: 开课前回想一下 — on wide windows (panel ≥ 1480) the 总控 今天 card shows, beside the 上课 group, the concept pages saved in each course's previous lesson; clicking one opens it in the reader, and the footer links to the subject's 领域 page (`recall.ts`, `use-recall.ts`, Bear `recall-block.tsx`). Hidden on D1, on days without a main course, and when printing.
- Desktop: 技能与设置 has 检查更新 — shows the current version and checks GitHub for a newer one (`core/update/about.ts`, `use-about.ts`).
- Desktop: a dropped connection that is retried and then answers leaves one line instead of a stack of 「正在自动重试」 messages (`retry: "superseded"`, `retryCount`).
- Wording: 「导读课」 is now 「导读」 everywhere (the wording lint forbids the old name); 「明天 … 导读 C 语言」 uses the book's short name.
- Fix: light mode — switching away from the Chicago skin left its palette on `<html>`, so Bear showed white panels with unreadable titles (`clearPalette()`); the activity feed's 看回答 no longer grows with the body text zoom; the ＋ label and ↷ marker are readable in light mode.

## v0.15.0 — 2026-11-15

- Desktop: 今天学过 — the 总控 今天 card ends with one line listing each main course studied today and its first-to-last time (「CTM D3 08:10–09:40」), read back from the session transcripts (`sessions.studied`, `main/data/studied.ts`); no totals, no new records. 技能与设置 has a checkbox to hide it (`showStudied`).
- Desktop: 书房 — the 总控's 书房 block has 「打开书房 →」, opening the reading page in a dialog with 计划内 / 导读 / 排队 / 计划外 and 文章与摘录. Closing a dialog and clicking the same button again reopens it (`toolRequest`, also fixes 新卡片 and 技能与设置).
- State convergence (user 11-15: one task is ticked in one place; reading the book lives in the 书房): 课后读 is stored in the book page's `## 课后读` section (`skills/reading/shelf-after.mjs`, `bookshelf.mjs after add/done`); 收课 writes it through `course_close after-read` in the same jj commit as the course page, and the course page refuses new 讲后读 rows; ticking 读完 writes only the book page (`shelf.afterDone`). `course.afterRead`, `course-state.mjs after-read` and `bookshelf.mjs lecture` are gone.
- 导读: the former 导读课 are 书房 guided books (`slot: guided`, `subject`, `days`) — read on the template's 导读 days one section at a time, ticked like 自读, 陪读 opens a session but nothing is closed. The 今天 card lists them under 阅读, the week grid's 导读 row is ticked like the other reading rows, `cycle.mjs day` reports `auxBook`. Course pages can be marked 停用 (`- 状态：停用（…）`): they leave the cycle and the board's main table.
- 周核实: ✓ only when the course page's weekly 周核实 is ticked; started but not closed shows ● 进行中.
- 书房 writes (读书 / 课后读 / 摘录 / 制卡 / 暂停 / 恢复 / 目标) each make one jj commit, and `wiki/shelf/index.md` is redrawn after every write.

## v0.14.0 — 2026-11-15

- Desktop: 学过了，直接勾掉 — every not-done 上课 row in the 总控 has a 「⋯」 menu (学过了 / 挪到别的日子 / 这节讲什么). 学过了 opens a dialog listing that lesson plus earlier unfinished ones of the same course; the 总控 ticks them in one plan transaction labelled 自报 (`course_plan commit --label 自报`, jj 「自报 <slug> <date>」), writes a 「用户自报」 learning record, and 「撤销这次改动」 undoes it (`plan-undo` recognises 自报 commits). A lesson can no longer be ticked by a plan commit without that label.
- Desktop: 总控 v3 — the six tiles became one status line (· separated, 技能与设置 and 让总控说说今天 at its right end); the panel is one column without block frames (今天 → 本周 → 术语 → 领域 → 总进度 / 书房 / 卡片); 今天 lists today's lessons first and folds the missed ones into 「之前没上的 N 节」; activity cards lead with the result; ＋ lists 开一门课 first.
- Desktop: 领域 page — the 总控's 领域 row opens a read-only page per subject: glossary on the left (grouped by lesson, Chinese and English), the 领域小结 or a concept page in the middle, and a 领域 session on the right that answers only from that subject's pages and learning records, with clickable citations (`skills/domain`, `domain.subjects` / `domain.glossary`, session role `domain` with a read-only guard and sandbox).
- Desktop: week grid headers say 主攻日 / 整合日 / 低强度日 / 休息日 instead of the data words; no Bear text is below 12px, readable grey text is at least 4.5:1, font sizes always use their paired line height (`scale-css.test.ts` guards all three).
- Skills: 课后读 is scheduled on the next class day of the other main course, but moves to this Saturday when that falls next week; the 低强度 Saturday brief lists every unread 课后读 of the week first.
- Fix: course and free sessions can no longer call `cycle_open`; renaming an old record heading no longer bypasses the 自报 check; staging without a course page no longer skips it.

## v0.13.1 — 2026-11-14

- Fix: reopening 学根 no longer flashes the 总控 session as a plain chat (「自由提问」, the old transcript filling the page) while today's cycle data is still loading. A restored session that settings remember as a cycle's 总控 session is shown as 总控 immediately (`use-control-session.ts`).

## v0.13.0 — 2026-11-14

- Desktop: 开下一周期 — from the planned last week of a cycle the 总控 panel's 本周 block shows a banner; its five-step wizard (accept the cycle → pick at most two mains → one main material each → 书房 → first-week preview) hands every answer to the 总控 in one folded message (`next-cycle.ts`, `use-next-cycle.ts`, Bear `next-cycle.tsx`). The 总控 writes through the new `cycle_open` transaction (stage → check → the user agrees → one jj 「开周期」 commit), which 「撤销这次改动」 can undo. Data: `cycle.mjs accept / preview` (`cycle.accept`, `cycle.preview`), `skills/cycle-plan/cycle-open.mjs`; `plan-undo.mjs` recognises 「开周期」 commits.
- Desktop: the 总控 right column is an activity feed — one card per turn, plan changes listed and marked on the week grid / month calendar with a banner, a wide reader for the full answer, and 「撤销这次改动」 that restores the files this turn's 计划 / 顺延 commits changed (`plan.undo`; refused when they changed again later).
- Desktop: 术语 block under 本周 lists the concept pages saved in the last two weeks, filters by course, and opens each page in the reader (`wiki.read`) with 上一个 / 下一个 and ← →; 在 Obsidian 打开 stays in the reader.
- Desktop: panel v2 — the 今日卡 groups 上课 / 阅读 / 复习, reading rows have a checkbox and 陪读 → (a free session folded as 「陪读」), 周核实 shows ✓ by `verifiedOn` in the card and the week grid; user-facing names are 主课 / 导读课 / 课后读.
- Desktop: session tabs in the top bar (总控 + courses opened today + a temporary tab + ＋), busy dots, ⌃Tab cycling, Bear ⌘0 back to 总控; tabs that do not fit move into ＋.
- Desktop: unread 课后读 blocks follow you to today and merge per course (「原排 11-10 起 · 3 段」); one tick records every block in order.
- Fix: refreshing the window while messages were queued and then stopping no longer removed the answer being written (queued prompts are kept in the rebuilt history, `withQueued`).
- Fix: after an undo, the next message always carries the undo note (one-shot `setOnceNote`), so 学根 no longer answers from the dates before the undo. 「在周表格里看」 scrolls the page to the week grid.

## v0.12.2 — 2026-11-13

- Fix: clicking 核实 → (or 开课 →) again for a course already opened today re-sent the same request, so 学根 started the weekly check over (a real 离散 session got it four times). Reopening today's session now only switches to it when it already holds that request (`alreadyAsked`); the check reads the history the agent just sent (`controller.openedHistory()`), because React state still lags when `openSession` resolves.

## v0.12.1 — 2026-11-13

- Fix: the 总控 panel's 本月 view showed nothing (the month data was never passed from the assembly hook to the panel). The panel now defaults to the week view and pages weeks / months with ‹ 今天 ›; a week- or month-cell click shows that day in the 今天 block with a 回到今天 link, and the 今日卡 stays on the panel while paging. Added a regression test over the assembly hook.

## v0.12.0 — 2026-11-13

- Desktop: the 总控 session is one page — six status tiles, 今天, 本周 / 本月 (week table with short cells, month calendar), 总进度, 书房 and 卡片 (`ControlPanel` slot; design `?d=dash`, `docs/desktop/PANEL-PLAN.md`). No 课程与计划 drawer or ⌘1–5 in the 总控; 技能与设置 and 新卡片 open as dialogs. The layout follows the panel's own width, so a 1440 window with the chat column open stacks 今天 above 本周.
- Desktop: 书房 rows can 暂停 / 恢复, 改读法, 设目标日期 and 加一本书; each is handed to the 总控 as a folded request (`control-prompts.ts`), never written by the panel itself. `bookshelf.mjs` gains `pause`, `resume`, `target` and a `## 暂停` section.
- Desktop: switching sessions while 学根 is answering asks first (「切换 / 等它说完」). 切换 stops the answer like the stop button and waits for it to settle, so the part already said is saved — before, Pi's `dispose()` dropped it (`agent/restart.ts`). Messages still queued go into the new session's input field.
- Desktop: clicking 开课 twice no longer opens two sessions; 书房 读完这段 / 摘几句 and 阅读队列 writes ignore a second click while the first is running.
- Skills: auxiliary courses are 带读 — no end date, carried across cycles; 讲后读 pages read are recorded on the book page (they never were since 11-08); the day a shelf book resumes no longer lists a block to read today.
- Tooling: `scripts/lint-wording.mjs` checks user-facing wording against the word list (part of `npm test`); `XUEGEN_TODAY` and `XUEGEN_ANKI_URL` pin the date and Anki endpoint for scenario walkthroughs.
- Fix: book titles in the panel no longer show their `raw/…` source path.

## v0.11.0 — 2026-11-11

- Desktop: the installed app finds `jj`, `pdftotext` and `node` — an app opened from Finder has no shell `PATH`, so Homebrew's directories are added at start (`withToolPath`). Before this, 收课 / 计划 / 顺延 from the installed app wrote their files but never recorded a jj commit, and 「撤销这次收课」 could not work.
- Desktop: stopping an answer also clears messages queued behind it (Pi `clearQueue()`): they leave the conversation and go back into the input field (above anything already typed), instead of being sent out of order later.
- Desktop: OpenDesign's temporary `resolve Billing Scope: status 503` is retried like other connection errors instead of being treated as a billing failure.
- Desktop: a course session can record 「以后讲<科目>都…」 — the close staging may `add` its own subject page and change only its 讲解偏好 section (≤ 15 lines, jj label 「偏好」). 「撤销这次收课」 now calls `course_close undo`; 「不记录，直接结束」 no longer offers an undo. Session titles keep course names with spaces (「C 语言 D1」).
- Guard: a course session's `pdftotext` must name `-f`/`-l` and read at most 10 pages.
- Scripts: 书房 records one block per book per day — a second `done` the same day is refused with 「今天这段已记过」; `lecture` does not record the same course and pages twice and strips a leading 「讲后读」 from the label.
- Scripts: `vault-lint.mjs` also reports broken `[[…]]` links (`broken-link`) and concept pages without frontmatter or `sources:` (`frontmatter`, same wording as the close check).
- Scripts: postponing leaves completed lessons where they are and does not let them hold a day; `course-state verify` reports course pages without a schedule marker, and task counts agree between the board and `list`; after-read ticks drop the old 「——…」 note; flashcards missing `END` are reported as broken instead of being glued to the next card; `calendar month` rejects months outside 01–12.

## v0.10.0 — 2026-11-10

- Cycles: a cycle is 7 weeks of study, not fixed dates. `cycle.mjs` derives each cycle's actual end from its main courses' last scheduled lesson (`loadElasticCycles`, `elasticCycles`), shifts later cycles, recovery weeks and the route's end by the same delay (`shiftRoute`); `day` / `week` / `month` / `overview` report actual dates, `overview` adds `plannedEnd` and `delayDays`. Weeks keep counting by calendar (a late cycle gets a W8). Cycle pages and `route.md` keep the planned dates. Auxiliary courses do not move the end.
- Scripts: `course-schedule.mjs plan --elastic` (and `course-close.mjs schedule --elastic`, `course_plan` `elastic: true`) lays lessons out up to `--end` but does not record `end=` in the schedule marker, so a main course's postponement is never cut at the planned cycle end.
- Desktop: `course_plan` gains `shift` — the 总控 session postpones a course (`slug` + `today`, same transaction as `course_close shift`, jj 「顺延」). Saying 「顺延今日内容」 in 总控 postpones every course's unlearned lessons of today.
- Desktop: the route timeline in 总进度 draws one cell per calendar week of each cycle (7, or more when it ran late).
## v0.9.0 — 2026-11-10

- Vault layout: the old Chinese names are gone (`wiki/知识`, `wiki/书房`, `Clippings`, board at `wiki/courses.md`). Code and skills only know the English layout (`wiki/knowledge`, `wiki/shelf`, `clippings`, `wiki/_generated/courses.{md,html}`, created when missing). Run `rename-vault.mjs` on an old vault before upgrading.
- Scripts: `vault-lint.mjs` no longer reports empty directories deeper than `raw/<d>/<d>/` (structure that came with the material, e.g. a downloaded repository's `.gitkeep` folders).
- Scripts: `bin/xuegen-data-root.mjs` expects `vault/ sessions/ workspace/` under the data root and explains how to rename an old `库/ 会话/ 工作区/` root.
- Scripts: `anki-sync push` links cards that Anki already has but the Markdown lacks an ID for (Anki reports a duplicate, exactly one note with the same front, ID not used elsewhere): the ID is written back and reported as `linked`, so such cards stop showing as pending forever.
- Desktop: `exactOptionalPropertyTypes` is on for both TypeScript projects, as `apps/desktop/AGENTS.md` requires; `App.tsx` is back under 450 lines (document appearance effects moved into `core/settings/use-document-appearance.ts`).

## v0.8.0 — 2026-11-10

- Desktop / skills: **close transaction** (`skills/course/course-close.mjs`, tool `course_close`). A course session writes its course page, concept pages, records, `index.md` and `log.md` into a staging copy under `<workspace>/.close/`; `check` validates ownership, conflicts, append-only log/index, the course page and new concept pages; `commit` writes every file atomically (temp file → fsync → rename, journal for crash recovery), relocks, redraws both course boards and records one jj commit. `undo` restores the files the last 收课 changed (new pages are kept and listed), refusing when they were changed since. `shift` does the start-of-lesson postponement the same way (jj 「顺延」); save points commit as 「存档点」 so undo never takes them; `snapshot` renders the dated PNG outside the sandbox.
- Scripts: postponing never runs past the cycle's end — the schedule marker keeps `end=`, lessons pushed beyond it move to 「留到下个周期」.
- Desktop: **session roles and a tool guard** — 总控 / 课程 / 自由 sessions get fixed write lists (course pages only through the tools, 总控 does not write concept pages, the vault's own rules and `raw/` are read-only, credentials are never readable); every tool call is audited in `guard.log`.
- Desktop: **system sandbox for bash** (`@anthropic-ai/sandbox-runtime` 0.0.81, macOS): bash runs under a per-role seatbelt profile generated from the same rules — protected pages, the board, the calendar and `raw/` cannot be written, renamed or moved; credentials cannot be read; network is closed except AnkiConnect through the sandbox proxy. A refused command reports why and which tool to use; a sandbox that cannot start refuses the command. `XUEGEN_SANDBOX=off` turns it off for emergencies.
- Desktop: dedicated tools `course_plan` (总控: unlock / lock / schedule / board) and `calendar_write` (calendar notes).
- Desktop: the 总控 session's first message after each launch also asks 学根 to re-read its skills, so a cycle-long session does not follow outdated instructions.
- Desktop (Bear): no 「复制 Markdown」 button and no 「（太久了可以点输入框的停止）」 hint.
- Vault layout: code and skills accept both the old Chinese and the new English vault names (`wiki/知识` / `wiki/knowledge` …); `rename-vault.mjs` and `vault-lint.mjs` prepare the rename.
- Scripts / desktop: cards now sync straight into Anki via `wiki-save/anki-sync.mjs push` (AnkiConnect `addNote` with the file's tags, `<!--ID:-->` written back so Obsidian_to_Anki skips them, `书房::*` decks get the 「书房」 preset); the data channel gains `cards.sync` (no UI wired yet).
- Scripts: `bin/xuegen-data-root.mjs <数据根>` wires a new machine to the data root — `sessions`/`learning` symlinks and `wiki.json`, refusing to overwrite existing links or real directories (`--dry-run` to preview).
- Scripts: 书房 — queued books' finish dates in `书房/index.md` and `list` chain after the book being read (they used to count from today); `plan` refuses a book that is not being read instead of writing today as its start.

## v0.7.0 — 2026-11-09

- Desktop / scripts: 书房 — whole books live in `wiki/书房/` (one page per book, `bookshelf.mjs`): every day one block of ≤ 10 pages, one planned book at a time (the next starts automatically), one free book. The 今日卡 shows the block (「第 n / 81 天」, amber with 「晚了 N 天，读完日期顺延到 …」 when behind, 「其中 pp.… 讲后读读过，照读」 on overlap) with 「读完这段」 (10-second undo); a read block shows 「已记下，明天 …」 and 「摘几句」, an inline form that saves one sentence and its page into the book page without a model call. The reading panel gets a 书房 section above the queue: progress, next block, 接下来几天, 核心页已读, 摘录 with 「把 N 句做成卡 →」 (学根 drafts, you approve, cards go to the 「书房::<书>」 deck), the queue with chained finish dates, and the free slot.
- Scripts: dates follow what was actually read — a missed day pushes the finish date, a block read today moves the next one to tomorrow, `plan --write` saves the start date; 「读完了」 on a 讲后读 writes into the 书房 page (读书记录 + 核心页已读) when the course links `[[书房/<书>]]`.
- Desktop: a question with a table shows as a table in the pin rail; Enter while an input method is composing no longer sends; Escape stops an answer even with text in the field, and puts the message just sent back into an empty field; 「起草卡片」 and 「做成卡」 fold to 「制卡」 instead of 「旧指令」.
- Desktop: the 总控 no longer flashes earlier conversation when the window regains focus or an answer ends (resources keep their last value while reloading); 「开课」 on a course whose opening failed today (学根 never answered) sends the opening again instead of only switching.

## v0.6.1 — 2026-11-09

- Desktop (Bear): matches the approved mockups — skills panel in three layers with 「已安装 · N」 and an outlined 「获取」; no progress bars under decks; a disabled solid button reads as disabled; the drawer makes room instead of covering the 今日卡; only the expanded course in 总进度 gets a tint; the calendar's today cell is a tint with an accent number; reading dates read 「11-14 周六」; style choices are one size smaller; 「回到最新」 hangs above the composer and disappears when the bottom is in view after switching sessions; the `/` menu shows a key hint; 总控 with no conversation today says so.

## v0.6.0 — 2026-11-08

- Desktop: 学根 opens on this cycle's 总控 session (once per run, sends nothing; startup's restored session does not block it). A 今日卡 at the top of the 总控 thread lists today from local data — lessons (开课 →), aux, missed lessons, 周核实, 讲后读 (读完了), books due, Anki — in all three skins (`ControlCard`, `ThreadProps.header`). The daily brief is no longer sent automatically: 「让总控说说」 sends it, folded as 「今日简报」. Chicago's 今天 window has 「总控 →」.
- Desktop / scripts: 「读完了」 checks the 讲后读 line in the course page's `Today` without a model call (`course-state.mjs after-read`, `course.afterRead`), notes it in the book's reading page and rebuilds the course board.
- Desktop: the `/` menu is grouped by task (风格 / 上课 / 会话 / 打开 / 技能) with `/默认` and `/收课`; skills show a Chinese name and one line; buttons read 「开课 →」 / 「回到这节课 →」.
- Desktop: commands the UI sends carry an action marker and show as one folded line; course sessions offer 「总结 · 制卡 · 收课」 above the composer.
- Desktop: a session list grouped by day (title ▾, `⋯`, `/会话列表`, all skins) and the calendar's 「这天的会话」.
- Desktop: 「总结 · 制卡 · 收课」 appear only after 学根 has answered something in the course session.
- Skills: `course` writes concept pages at 收课 instead of before the lesson (the lesson starts right after the 今日要点 box), with a filled example in `references/concept-page.md`; 收课 first checks the session actually taught something, does every write inside one unlock, follows `references/record.md` for the record (no reading script source) and checks `week.done` with `list`. `teach` follows.
- Desktop: the answer-in-progress line shows elapsed time and step count (「正在动手：… · 11 秒 · 第 1 步」), amber past 3 minutes.
- Desktop: the 总控 session shows only today's conversation under the 今日卡; earlier days fold into 「▸ 更早的对话 · MM-DD 起 · N 条」 (restored messages now carry their time).
- Desktop: 「读完了」 waits 10 seconds with 「撤销 · N」 before writing; after 收课 the composer offers 「撤销这次收课 · 制卡」; 「收课 ▾」 adds 「收课，不写概念页」 and 「不记录，直接结束」; lesson and 今日卡 buttons say what they will change on hover.
- Desktop: calendar legend adds 「读书 = 读原书」; Bear skill checkboxes match the skin. `instructions.md`: 学根 speaks plainly — no script names, commands or field names unless asked.
- Desktop (Bear): one scale for type (12/14/16/18/24 with paired line heights), weights (400/500/600), spacing (4px base), radii (4/8) and a 12-step gray; secondary text and links darkened to ≥ 4.5:1 on every background step (the faintest gray is no longer used for text). Default UI text 13 → 14px.
- Desktop (Bear): states filled in — a 2px focus ring that is visible on every background, a blue border on the focused composer and panel fields, a zero-specificity hover fallback for buttons, disabled buttons in a muted gray with a not-allowed cursor (no more half transparency), 「正在读取…」 in the 今天 and 日历 panels while loading, and a readable placeholder.
- Desktop (Bear): the 总控 今日卡 uses UI type instead of growing with the body text, and its current row is the one loud thing; selected tabs and styles get a 2px accent underline; panels group by space instead of row lines and nested boxes; calendar cells are taller and the cycle start/end shows as a top line instead of a label over the date.
- Desktop (Bear): course sessions — the folded pin chip no longer covers the first line, the old-session notice is one light row, pre-marker `/skill:` commands fold to 「旧指令 · name」, the composer row keeps styles left and 「总结 · 制卡 · 收课」 right without breaking labels; the `/` menu hides 「上课」 outside a course; menus and the session list use the gray scale (current session on a gray row, wider course column with the full name on hover); the reading panel's 「加入」 is the panel's one solid button.
- Desktop (Bear): dark appearance that follows the macOS setting — the gray scale, accents and danger color have dark values that keep every text step ≥ 4.5:1; buttons with a solid accent flip their text color; the avatar and the window background follow too. When the pin rail folds into its chip, the chip sits on a bar the transcript scrolls under.

## v0.5.0 — 2026-11-08

- Principles: `docs/platform/PRINCIPLES.md` — the vault holds four kinds (原料 / 知识 / 意图 / 进度), one fact lives in one place, teaching preferences are scoped (global `wiki/profile.md` → subject page `## 讲解偏好` → course → session, subjects isolated), sessions are disposable and context has a budget. `AGENTS.md` points every change at it.
- Desktop: the teaching style picked in the UI holds only for that session (in memory, today only); a new 「默认」 choice (the default) sends no `[风格：…]` prefix so 学根 follows the subject's 讲解偏好. `desktop.json` no longer stores `courseStyles` / `sessionStyle`. The new-course request mentions a style only when one is picked.
- Desktop: at 60% context in a course session a notice offers 「先存档 →」 (学根 writes a checkpoint into the course page's Next Session), then 「开新会话接着上 →」 opens a fresh session that continues from it.
- Desktop (Bear) / calendar: 讲后读 lines in a course's `Today` count as reading due on their day; a 低强度 day with reading shows 「读书」 and reading days get a dot.
- Skills: `course` has one ordered 开课顺序 (讲后读 check + recall question replace `teach`'s opening diagnosis), reads the course page whole once per session then by section, reads books ≤ 10 pages at a time, writes preferences only to its own subject after confirmation, archives older closing records past 2, keeps plan changes in `log.md` only, and hands whole-book reading to `reading`; screenshot and weekly-check details moved to `course/references/`. `teach`: default style from the preference layers; formulas and Mermaid render on desktop; aux 要点 2–4. `reading`: textbook reading (a `sources/` page as the source, `--every 14`, `--due <date>`, `note`). `cycle-plan`: 低强度 brief reads the reading queue; no time estimates. `calendar` no longer claims 「今天学什么」.
- Scripts: `reading-queue.mjs` accepts `wiki/(知识/)sources/` pages as sources (links written without the prefix), fixed intervals (`--every`, keeps the rhythm on next/postpone), `--due YYYY-MM-DD` and `note`; `reading-queue.mjs` and `flashcards.mjs` read the knowledge folders from `wiki/知识/` when it exists, else `wiki/`.

## v0.4.1 — 2026-11-08

- Desktop: 检查更新 reads the version from the `releases/latest` redirect (via `net.request`, since `net.fetch` hides the final URL) instead of the rate-limited GitHub API; the zip URL follows the fixed asset name and the notes come from the release's `notes.md` asset (optional). `RELEASE.md` uploads `notes.md` with each release.
- Desktop: a repeated error (e.g. the same 429 rate limit on every retry) shows once, with the latest detail; unrecognised errors are still told apart by their text.
- Desktop: closing a notice closes that notice (skin notices first, then chat errors, then the stale-session notice), not a neighbour.
- Desktop: opening and resuming a course, and 改计划, name the course file by absolute path and the vault root, so 学根 no longer searches for the vault. `course-state.mjs list` reports each course's `file`.

## v0.4.0 — 2026-11-06

- Desktop: a course session from an earlier day (after a relaunch, or left open overnight) shows 「这是 11-04 的「…」会话。开今天的课 →」; the button starts today's lesson in a fresh session. Notices can carry a button (`NoticeItem.action`), implemented in bare, Bear and Chicago.
- Desktop: in a course session, the next prompt carries 「[课程页或技能可能已更新：先重读课程页和要用的技能，以文件为准]」 when the course page changed since the session's last answer, or on the first prompt after a relaunch or update. `course-state.mjs list` reports each course file's `changedAt`.
- Desktop: 改计划 and 周核实 open a fresh session when the course's remembered session is from an earlier day.
- Desktop: the board also reloads when the window regains focus (at most every 5 s) and when the local day changes.
- Skills: no time estimates — lessons say what is studied (chapters, pages, points, done-when), never 「约 N 分钟」 or an expected finish date; 原书通读 assigns one stretch per Saturday. `course`: re-read the course page before opening, continuing, comparing plans or answering progress questions; one session per course per day. `cycle-plan`: the brief lists overdue 讲后读 with 「!」. The 排课 request and form hint say 「按教材章节切课次」.

## v0.3.0 — 2026-11-06

- Desktop: `/总结` asks 学根 to sum up the lesson as a 今日要点 box (`> [!abstract]`, one `- **术语**：定义` line each) plus one `[!question]` callout per missed or unfinished point, so the pin rail fills even in a session that never loaded `teach`.
- Desktop (Bear, Chicago): table cells render inline Markdown (bold, code, math) instead of the raw text.
- Skills: main-subject courses must read the original book. `course` adds 原书「讲后读（错开）」 — the lesson's core pages (about 12–20, chosen when the lesson opens) are read on the other main subject's next lesson day, with a Today checkbox set at closing — and a `## 原书通读` section that reads the whole book in order at a normal pace (about 60 minutes each Saturday), not bound to the cycle end. `cycle-plan`: the 深度 brief lists today's 讲后读 and the 低强度 brief the next 原书通读 stretch.
- Desktop: an unused import in a command test no longer fails `npm run lint`.

## v0.2.1 — 2026-11-06

- Skills: lessons check the course's cycle role at start (aux: ≤ 45 min, overview, no 检查理解, no cards); 周核实 procedure for main courses; 总控 brief lists the aux lesson; reading can clip a URL into `Clippings/`; card drafts are shown before anything is written; concept-page and material-status rules made consistent; calendar hands schedule questions to cycle-plan/course.
- Desktop: answers to a 检查理解 question carry 「第 N 题：」; 让学根起草 / `/制卡` ask for a draft only; the 90-minute label is gone.
- Desktop (Bear): 排课 from the cycle view plans on the cycle — the form shows 「C1 辅助 · 周一 · 周三 · 每节 ≤ 45 分钟 · 排到 12-24」 instead of start/end/rest fields, and the request tells the `course` skill the subject, role, days and cycle end. `course` skill: a 「学习周期里的课」 section (days from the template, aux ≤ 45 min and not assessed, overflow to the next cycle, check afterwards).
- Desktop (Bear): calendar cell labels are cut with an ellipsis instead of spilling out of the cell.
## v0.2.0 — 2026-11-06

- Desktop: packaged as 学根.app (`npm run dist`, unsigned zip; bundled skills found under `Resources/xuegen`). In-app update: the packaged app checks this repository's GitHub releases (quietly 8 s after start, or via 学根 → 检查更新…), shows an update bar (改进条目、稍后、更新并重启), downloads with progress, then swaps the app bundle and relaunches; only this repository's release assets are accepted.
- Desktop (Bear): 总进度 v4 during a cycle — expected end above the 12×7 week grid, a 「C1」 cycle line with range and days left, one block per main subject (its days, cycle courses as compact cards with the next lesson on one line; expanded: next three lessons, all lessons, style pills, 改计划, 开始), materials and finished courses folded at the bottom of each subject, aux rows, and folded 路线外 / 已学专题. `cycle.mjs overview` adds each subject's days and every lesson of each course.
- Desktop (Bear): a pin rail in the margin left of the chat shows the lesson's 今日要点 box (`> [!abstract]`) and the latest round of 检查理解 questions, with jump links back to the source message; when the margin is too narrow it folds into a 「要点 N · 题目 M」 chip. `teach`/`course`: each lesson first writes its core terms to `wiki/concepts/` (one page per term) and opens with the 今日要点 box; every question round uses `[!question]` callouts.
- Study cycles: the weekly template takes an optional 辅助 column — each 深度 day pairs a main subject with an auxiliary one (next cycle's main subject; short, not assessed). `cycle.mjs` marks courses main/aux and checks aux courses against their own days. Bear: calendar cells show the aux line, the day detail and 今天 list the aux lesson, 明天 mentions it, and 总进度 has a 辅助 block (course progress or 排课).
- Desktop: the 新课程 form drops 每天时长 (the `course` skill now estimates each lesson's length from the material's difficulty and length) and adds 原书 — 带读 / 先读后讲 / 边读边讲, with a one-line hint — carried into the create-course request.
- Desktop: the answer-in-progress line is drawn once under the transcript and stays for the whole answer (正在思考 in the gaps between tool steps), so it no longer disappears, jumps between blocks or redraws the avatar; Bear drops the breathing fade under the shimmer. Each course's first lesson of the day opens a fresh session (later clicks that day return to it), so 学根 reads the course file anew instead of answering from an older session.
- `course` skill: each course records 原书：带读 / 先读后讲 / 边读边讲 (reading the original inside the lesson's time, as its own checkbox for 先读后讲), and lessons follow the textbook's table of contents when there is one (`骨架：教材目录` / `骨架：自拟`).
- Study cycles: a 深度 day in the weekly template now links a subject (`[[subjects/<slug>\|短名]]`), not a course. A cycle's courses are the courses linked from those subject pages (`→ [[courses/<slug>|短名]]`, the alias is the short name) with a new lesson inside the cycle, so several materials of one subject can each have their own course and schedule; `check` requires every course's lesson weekdays to be its subject's 深度 days, no two courses of one subject on the same date, and a course for every template subject. Desktop (Bear) 总进度 now shows only the expected end date and the 12 cycles as 7 week cells each, groups the cycle's courses under their subjects, and offers 排课 on unplanned materials (opens the new-course form prefilled).
- Desktop (Bear, design `?d=plan`): 总进度 opens with the two-year route — 「预计结束 2028 年 7 月 20 日」, weeks left and buffer, a 12-segment cycle strip that expands to every cycle's subjects and dates — then the current cycle (start → end, days left, next cycle) and one card per cycle course (lessons done / total, end date, next lesson; a missed one is marked !). The calendar writes each day's use in its cell (the lesson's course short name, 整合, Anki, 恢复, blank on rest days), flags 「C1 起 / C1 完」, shows today as a filled circle and the selected day as a card, and lists the selected day's lessons, 周核实 and Anki. Data comes from the new `cycle.mjs overview` (`cycle.overview` request) and the extended `cycle.mjs month` (lessons, short names, cycle bounds, recovery days); the route is read from the new vault page `wiki/cycles/route.md`, which `check` compares with each cycle page. bare and chicago show the route end line.
- Desktop: the line under an answer in progress now says what 学根 is doing — 正在思考 / 正在查资料：<path> / 正在动手：<command> / 正在写 — with, in Bear, a 24px avatar whose expression matches (thinking / searching / working / writing). Read-only tools and read-only shell commands (cat, ls, grep, wc, …) count as 查资料; JSON tool arguments show only the command or path.
- Desktop: a 总控 session per study cycle, not tied to any course — opened with `/总控` or 「总控 →」 in the 今天 cycle view; the first opening each day asks `cycle-plan` for the daily brief; the title reads 「总控 · C1」. In Bear the title carries a 22px ink avatar (grokbot-web, BSD-3, bundled under `skins/bear/vendor/` from a reviewed commit) whose state follows 学根: thinking, working (tool running), notifying (missed lessons), sleeping (rest day), idle.
- Desktop (Bear): 总进度 groups courses by subject when the vault has a subject skeleton (`wiki/subjects/*.md`, read by the new read-only `skills/cycle-plan/subjects.mjs` via `subjects.list`): the cycle line with a 7-week bar, 主项 by subject (each course marked ✓ / ! / ○ / ● with 「本周 x/y · 总 a/b」, plus each subject's materials grouped by type), 辅助, 路线外 (「上次 MM-DD」; untouched for more than 14 days is marked !), 已学专题, and a legend. Without subjects the plain list stays.
- Desktop (Bear): the body column widens from 34em to 42em (about 40 characters at the default 24px) and scrollbars are hidden; the wheel and trackpad still scroll.
- Desktop (Bear): the 今天 window shows the study cycle on cycle days — 「第 N 周 · 周X · 深度日」, one focus block (today's lesson with 开始 →, a carried-over lesson marked 「顺延到今天」, the 整合 day's 本周 x/y per course with 核实 →, 不上新课, or 休息), other courses' missed lessons, Anki's due count, and tomorrow's line. The calendar labels cycle days 深 / 整 / 低 / 休, fades rest days, and shows 「第 N 周 · X日」 for the selected day. Data comes from `cycle.mjs` through the new `cycle.day` / `cycle.month` requests; bare and chicago show the headline line.
- Add the `cycle-plan` skill: one page per 7-week study cycle in `wiki/cycles/` (frontmatter + a 7-row weekly template of 深度 / 整合 / 低强度 / 休息 days). The read-only `cycle.mjs` answers what a given day or week holds (`day`, `week`) from the template and the courses' schedules, lists overdue lessons, and `check` verifies that each course's lesson weekdays match its 深度 days. The skill covers the daily brief, Friday integration, cycle acceptance and rotation, and registering materials to subjects; teaching and course state stay with `teach` and `course`.
- `course-schedule.mjs plan` gains `--days mon,wed` (new lessons only on those weekdays; reviews still on any non-rest day), `--extra YYYY-MM-DD,…` (one-off lesson days outside the weekly template) and `--reviews anki` (no review rows; Anki does the reviewing). `days=` and `reviews=anki` are kept in the schedule marker so `shift` reuses them; `shift` now moves missed lessons to the course's next lesson day, recomputes their reviews, and moves overdue reviews of finished lessons to today. Courses with `reviews=anki` propose flashcards at session close and write them only after the user confirms.
- Desktop (第 3 轮，按实际使用反馈): 点「开始学习/继续学习」立即显示本地开课卡片（上次学到这里 · 这次从这里开始），开课请求写明课程文件路径；今天已开过课的课程按钮变为「回到这门课」，只切回会话不重发开课消息；「显示 ▸ 正文字体」可切换像素/黑体/楷体/宋体，「正文字号」按字体给档位（像素 12/24px，平滑字体 15–24px），新用户默认 24px，正文行宽约 36 字、行高 1.6，代码与字符图保持 12px 整数倍；生成回答时只滚到回答开头；对话标题栏显示上下文用量（≥80% 提示即将压缩），压缩时在对话里留一行提示，可手动「立即压缩」；阅读窗口说明用途；「今天」窗口新增「明天」；新课程表单增加截止日期与休息日。
- Add `course-schedule.mjs` to the `course` skill: lessons are laid out day by day up to the deadline (rest days skipped), each lesson gets reviews at +1/+3/+7/+14 days, missed days shift the rest of the schedule forward, and dates are only ever computed by the script. The course parser (and so the calendar) now also reads full `YYYY-MM-DD（周X）` plan dates. `teach` answers are organised in short headed blocks with one bolded key sentence and a check every 3–5 paragraphs.
- Desktop (第 2 轮): 每门课使用独立会话（重启后可恢复，窗口标题显示课程名）；总进度新增「新课程」「改计划」；学根答完后自动刷新侧边面板；锁定页面缩放，⌘+/⌘-/⌘0 改为按皮肤档位放大正文；修复 `/skill:` 前缀与折回显示；新增 CI 与依赖方向 lint 规则。
- Desktop (第 1 轮修复): 对话正文与输入区在窗口内居中；侧窗关闭后可从图标列（新增「今天」图标）、「学习」「显示 ▸ 显示全部侧窗」重新打开；模型菜单只列有凭据的模型、切换模型与思考强度写回默认并在菜单栏显示模型短名；`/` 菜单按完全匹配 > 前缀 > 包含 > 说明排序，新增 `/新会话`、`/继续会话`，未知斜杠命令不再发给模型；`teach` 用 `> [!question] 检查理解` callout 输出检验题，「我来回答 / 给点提示 / 跳过」在界面内可用；阅读「下次接着读」记录位置、「加入阅读」加「今天就读」勾选；日历详情显示课程名、日志去掉 `log` 前缀、标记放大；「今天」窗口以「今天计划」列出当天具体项；`/加入阅读` 聚焦输入框、`/制卡` 发送起草指令。
- Add the opt-in `reading` skill for incremental reading: one Wiki state file per source in `wiki/reading/`, excerpts in `wiki/extracts/`, scheduling changed only through `reading-queue.mjs`, raw sources kept read-only, and cards made through the existing `wiki-save` rules (at most 10 per excerpt).

- Add the `article` skill for abstracting learning material into precise knowledge hierarchies without drafting prose.
- Default new profiles, and profiles without an explicit `tuiMode`, to Pi's regular terminal mode so the input editor follows terminal scrollback instead of staying in the fullscreen dock.
- Apply retrieval-first, chunking, transfer, spacing, and interleaving guidance by learning depth without adding a review database.
- Document raw Markdown copying with `/copy` and strengthen course-board verification reporting.
- Enable native MCP and deferred tool discovery in the isolated Xuegen profile.
- Forward `xuegen mcp` management commands and document pinned arXiv/PDF and Fetch installations.
- Store Python MCP environments in `mcp-tools/` to avoid the runtime's legacy `tools/` migration warning.
- Add opt-in `wiki-save` for existing Wiki relationships and Anki cards, with a private `wiki.json` vault binding.
- Keep teaching independent of Wiki access; reuse vault rules and preserve existing card IDs during requested saves.
- Add opt-in `course` with one Wiki page per course for materials, plans, evidence-linked activity checkboxes, and concise learning records.
- Keep course selection per conversation; preserve manual edits and avoid duplicate closing records when nothing changed.
- Route Wiki queries through a read-only workflow without updating pages or logs.
- Normalize and export `XUEGEN_HOME` so tool-side Wiki lookup matches the runtime profile, including relative paths.
- Render dated course PNG snapshots with weekly goals, overall milestones, learning evidence, and next steps using local Chrome without new dependencies.
- Preserve Markdown as the source of truth; reject invalid completion flags and avoid overwriting existing snapshots.
- Move course state to `wiki/courses/<slug>.md` and keep it read-only (0444 with a 0555 directory) so it can only change through the unlock-edit-relock workflow.
- Generate a `wiki/courses.md` dashboard from the per-course state files, and add a read-only `course-board` skill that displays courses and verifies locks and dashboard consistency.
- Support checking off and reverting activities at the end of a day, keeping an audit line instead of deleting the earlier checkmark.
- Render a self-contained read-only `wiki/courses.html` board from the same course Markdown: no server, scripts, CDN, or edit controls; opens offline and follows the system light/dark theme.
- Define the standard plan output (position, next step, week, today, milestones, full plan, records) in `skills/course/PLAN-STANDARD.md`, illustrated with the mech-interp course.

## 0.1.0

- Add the `xuegen` command with an independent local profile and learning identity.
- Include the `teach` workflow: diagnose, plan, derive, check, and review.
- Load bundled skills explicitly while disabling automatic discovery of unrelated configuration.
- Pin the upstream terminal runtime; keep credentials, sessions, and notes outside the distributable project.
