# agent/material — 画布资料

负责：把用户拖进来或从学房选的资料收进 `raw/`，拆出目录（PDF 书签、epub nav/ncx、Markdown 标题），
组装成画布 `kind: "material"` 节点；以及列出学房可选的资料。

- `outline.ts`：`extractOutline` —— 按扩展名拆目录；PDF 用 `pdfinfo` / `pdftohtml` / `pdftotext`，Markdown 按 `#` / `##` 切。
- `pdf-title.ts`：`pdfTitleFromXml` —— 从 `pdftohtml` 前两页 XML 取第一页有字那页上半部最大字号的行作标题。
- `epub-outline.ts`：`unzip -p` 读 container → opf → nav/ncx，取三层标题和 href。
- `intake.ts`：`intakeFile` —— 校验、去重（大小 + sha256）、复制到 `raw/papers|books|articles/`、带上原名、匹配书页/论文页。
- `add.ts`：`addMaterial` —— 收进库 → 拆目录 → 一次补丁加节点；同画布同 `file` 复用节点；空标题顺带命名（≤ 80 字，词边界断开加「…」）；md / txt 有第一个 `#` 标题就用它，没有才用文件名；`{url, title}` 带标题时过 `cleanMaterialTitle` 当节点标题，不再猜，文件名不变。
- `choices.ts`：`materialChoices` —— 书房的书（含缺失文件，科目取中文名）、有 `file` 的论文、`raw/` 下未登记文件（最多 200）。
- `wiki.ts`：frontmatter、书页 `## 目录`、书页/论文页查找。
- `split.ts` / `split-io.ts`：`material-split` 单独一次模型调用，取前 40 页 PDF 或全文，按外来资料包起来拆目录，校验重试一次后补丁只改节点的 sections/text/status/splitBy。
- `url-check.ts` / `fetch-url.ts` / `html-markdown.ts` / `url-material.ts`：`source.url` 的 http/https 与内网检查、最多 5 跳重定向、30 秒超时、100 MB 上限、arXiv 转 pdf、网页转 Markdown 存 `raw/articles/`、PDF 临时文件走 `intakeFile`。
- `exec.ts` / `xml.ts` / `file-title.ts` / `pdf-fixture.ts`：命令封装（60 秒、16 MB）、XML 还原、文件名标题、测试用最小 PDF。

不负责：画布文件读写（`agent/canvas-store.ts`）、界面渲染、模型调用。
