Closes #

## 做了什么
- 

## 伪代码（核验用）
<!-- 每个改了逻辑的脚本 / 模块一段：输入 → 检查 → 写什么 → 输出，失败时怎么办。只改文字的 PR 写「没有改程序逻辑」并列出改了哪些规则文字。代码里不写注释，为什么这样写也写在这里。 -->
```
函数或命令(参数):
  …
```

## 怎么验过
- [ ] 根目录 `npm test`、`npm run lint:skills`
- [ ] `apps/desktop`：`npm run typecheck && npm run lint && npm test`
- [ ] 真机 / 测试窗口：
- [ ] 新写或改动的代码里没有注释（`git diff origin/desktop...HEAD -U0 -- '*.ts' '*.tsx' '*.mjs' | grep -E '^\+\s*(//|/\*|\*)'` 只剩工具指令）
