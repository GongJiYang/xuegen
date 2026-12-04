#!/usr/bin/env bash
# 发版前更新 understand-anything 图谱并导出到 docs/wiki/graph-data/。
# 插件带生命周期钩子，不能常驻：这个脚本用 trap 保证无论成败都卸载。
# 会调用模型；平时不要当测试脚本跑。

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/../.." && pwd -P)"
cd "$REPO_ROOT"

cleanup() {
  local status=$?
  echo "[收尾] 卸载 understand-anything 插件"
  if ! env -u NODE_OPTIONS devin plugins remove --process-model in-process -y understand-anything; then
    if ! env -u NODE_OPTIONS devin plugins remove --process-model in-process --local -y understand-anything; then
      echo "警告：understand-anything 插件卸载失败，请手动跑 devin plugins remove understand-anything" >&2
    fi
  fi
  exit "$status"
}
trap cleanup EXIT

find_plugin_root() {
  local cache_root="$HOME/.local/share/devin/cli/plugins_cache/cache"
  local outer candidate mtime
  local newest=""
  local newest_mtime=0

  shopt -s nullglob
  for outer in "$cache_root"/github.com_Egonex-AI_Understand-Anything_understand-anything-plugin-*/; do
    for candidate in "$outer"*/; do
      if [ -f "${candidate}package.json" ] && [ -f "${candidate}pnpm-workspace.yaml" ]; then
        mtime="$(stat -f %m "$candidate")"
        if [ "$mtime" -gt "$newest_mtime" ]; then
          newest_mtime="$mtime"
          newest="${candidate%/}"
        fi
      fi
    done
  done

  if [ -z "$newest" ]; then
    return 1
  fi
  printf '%s\n' "$newest"
}

echo "[1/4] 安装 understand-anything 插件（只装本机）"
env -u NODE_OPTIONS devin plugins install --local -y --process-model in-process "Egonex-AI/Understand-Anything#understand-anything-plugin"

echo "[2/4] 找插件根并确认 core 已编译"
if ! env -u NODE_OPTIONS devin plugins info --process-model in-process understand-anything >/dev/null 2>&1; then
  echo "错误：安装后 devin plugins info understand-anything 仍找不到插件" >&2
  exit 1
fi
if ! PLUGIN_ROOT="$(find_plugin_root)"; then
  echo "错误：在 ~/.local/share/devin/cli/plugins_cache/cache/ 下找不到 understand-anything 插件根" >&2
  exit 1
fi
echo "插件根：$PLUGIN_ROOT"

if [ ! -d "$PLUGIN_ROOT/packages/core/dist" ]; then
  if ! command -v pnpm >/dev/null 2>&1; then
    echo "错误：packages/core/dist 不存在且找不到 pnpm；请先装 pnpm 再重跑" >&2
    exit 1
  fi
  (
    cd "$PLUGIN_ROOT"
    env -u NODE_OPTIONS pnpm install --frozen-lockfile
    env -u NODE_OPTIONS pnpm --filter @understand-anything/core build
  )
fi

PROMPT="$(cat <<EOF
在仓库 $REPO_ROOT 上运行 understand-anything 插件的 understand 技能，做增量更新（不是全量重建）：

/understand-anything:understand $REPO_ROOT --language zh --no-auto-update

要求：
1. 不要加 --full；按技能 Phase 0 的增量路径走。若图谱已经和当前提交一致、技能询问下一步，按「什么都不做」处理并正常结束；若 incremental-plan 是 SKIP，按技能要求 finalize 后结束。
2. 全程无人值守：技能里要用户确认的地方按现有 .ua/.understandignore 与上面参数直接接受，不要停下来等人。
3. 摘要、标题、导览等全部文本用中文（--language zh）。
4. file-analyzer 子代理一次只派 1 个，跑完再派下一个；这覆盖技能里「最多 5 个并发」的默认做法，免得撞 Free 模型速率上限。其他只读/合并步骤不需要并发子代理。
5. 所有 node 命令前加 env -u NODE_OPTIONS（本机 NODE_OPTIONS 指向一个已删除的文件，不去掉会报错）。python 用 /opt/homebrew/bin/python3（系统自带的 3.9 跑不了合并脚本）。
6. 只写 $REPO_ROOT/.ua/ 下的文件。不改仓库里任何其他文件，尤其不要写 docs/wiki/graph-data/；不 git add / commit / stash / push。
7. 不要启动 dashboard，不要安装或启用自动更新钩子。
8. 插件根目录是：PLUGIN_ROOT=${PLUGIN_ROOT}。技能里找插件根的步骤一律用这个路径；不要用 ~/.understand-anything-plugin 或 ~/.understand-anything/repo（那是旧版，缺脚本）。packages/core/dist 已由外层脚本确认或编译。
9. 这是非交互模式，需要人确认的命令会被拒绝：不要联网安装东西，不要删仓库外的文件；被拒就换只读或只写 .ua/ 的做法，不要停下。
10. 跑完报告：knowledge-graph.json 的节点数、边数、层数、导览步数；本次增量重分析了几个文件 / 几批、失败重试了几次。
EOF
)"

echo "[3/4] 跑 Devin 增量分析（会调用模型）"
env -u NODE_OPTIONS devin -p --model swe-2-1-high --permission-mode smart --process-model in-process -- "$PROMPT"

echo "[4/4] 导出公开版图谱"
env -u NODE_OPTIONS node "$REPO_ROOT/scripts/wiki/export-graph.mjs"
