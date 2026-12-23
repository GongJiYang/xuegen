# agent/material — 画布资料

负责：把用户拖进来或从学房选的资料收进 `raw/`，拆出目录（PDF 书签、epub nav/ncx、Markdown 标题），
组装成画布 `kind: "material"` 节点；以及列出学房可选的资料。

- `outline.ts`：`extractOutline` —— 按扩展名拆目录；PDF 用 `pdfinfo` / `pdftohtml` / `pdftotext`，Markdown 按 `#` / `##` 切。
- `epub-outline.ts`：`unzip -p` 读 container → opf → nav/ncx，取两层标题和 href。
- `intake.ts`：`intakeFile` —— 校验、去重（大小 + sha256）、复制到 `raw/papers|books|articles/`、匹配书页/论文页。
- `add.ts`：`addMaterial` —— 收进库 → 拆目录 → 一次补丁加节点；同画布同 `file` 复用节点；空标题顺带命名。
- `choices.ts`：`materialChoices` —— 书房的书（含缺失文件）、有 `file` 的论文、`raw/` 下未登记文件（最多 200）。
- `wiki.ts`：frontmatter、书页 `## 目录`、书页/论文页查找。
- `exec.ts` / `xml.ts` / `file-title.ts` / `pdf-fixture.ts`：命令封装（60 秒、16 MB）、XML 还原、文件名标题、测试用最小 PDF。

不负责：画布文件读写（`agent/canvas-store.ts`）、界面渲染、模型调用。
