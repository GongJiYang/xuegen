// @vitest-environment node
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const SCRIPT = fileURLToPath(new URL("../../../scripts/lint-comments.mjs", import.meta.url));
const TIMEOUT = 20_000;
const FILE = "apps/desktop/src/example.ts";

const RUN_ENV: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
  if (value === undefined || key.startsWith("GITHUB_") || key.startsWith("GIT_")) continue;
  RUN_ENV[key] = value;
}

const GIT_ENV: Record<string, string> = {
  ...RUN_ENV,
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
};

async function git(root: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd: root,
    encoding: "utf8",
    env: GIT_ENV,
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout;
}

async function writeRepoFile(root: string, path: string, content: string): Promise<void> {
  const full = join(root, path);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, content, "utf8");
}

async function commit(root: string, message: string): Promise<string> {
  await git(root, ["add", "-A"]);
  await git(root, ["-c", "commit.gpgsign=false", "commit", "-q", "-m", message]);
  return (await git(root, ["rev-parse", "HEAD"])).trim();
}

async function initRepo(files: Record<string, string> = {}): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "lint-comments-"));
  await git(root, ["init", "-q"]);
  for (const [path, content] of Object.entries(files)) {
    await writeRepoFile(root, path, content);
  }
  if (Object.keys(files).length === 0) {
    await git(root, ["-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "base"]);
  } else {
    await git(root, ["add", "-A"]);
    await git(root, ["-c", "commit.gpgsign=false", "commit", "-q", "-m", "base"]);
  }
  await git(root, ["update-ref", "refs/remotes/origin/desktop", "HEAD"]);
  return root;
}

async function withRepo(
  files: Record<string, string>,
  fn: (root: string) => Promise<void>,
): Promise<void> {
  const root = await initRepo(files);
  try {
    await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function lint(
  root: string,
  env: Record<string, string> = {},
): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync("node", [SCRIPT, "--root", root], {
      encoding: "utf8",
      env: { ...RUN_ENV, ...env },
      maxBuffer: 16 * 1024 * 1024,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failure = error as { code?: number | string; stdout?: string; stderr?: string };
    return {
      code: typeof failure.code === "number" ? failure.code : 1,
      stdout: failure.stdout ?? "",
      stderr: failure.stderr ?? "",
    };
  }
}

it(
  "新增 // 注释报错，输出文件和行号",
  async () => {
    await withRepo({ [FILE]: "export const a = 1;\n" }, async (root) => {
      await writeRepoFile(root, FILE, "export const a = 1;\n// 新注释\nexport const b = 2;\n");
      const result = await lint(root);
      expect(result.code).toBe(1);
      expect(result.stdout).toMatch(/apps\/desktop\/src\/example\.ts:2 {2}\/\/ 新注释/);
      expect(result.stdout).toContain("lint-comments: 1 处");
      expect(result.stdout).toContain("伪代码");
    });
  },
  TIMEOUT,
);

it(
  "行尾注释、块注释、JSDoc 和 tsx 里的 JSX 注释都报",
  async () => {
    await withRepo({ [FILE]: "export const base = 1;\n" }, async (root) => {
      await writeRepoFile(root, "apps/desktop/src/trailing.ts", "export const a = 1; // 行尾\nexport const b = 2;\n");
      await writeRepoFile(root, "apps/desktop/src/block.ts", "/* 块注释 */\nexport const c = 1;\n");
      await writeRepoFile(root, "apps/desktop/src/jsdoc.ts", "/** JSDoc */\nexport const d = 1;\n");
      await writeRepoFile(
        root,
        "apps/desktop/src/view.tsx",
        "export function View() {\n  return <div>{/* JSX 注释 */}</div>;\n}\n",
      );
      await commit(root, "comments");
      const result = await lint(root);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("apps/desktop/src/trailing.ts:1");
      expect(result.stdout).toContain("apps/desktop/src/block.ts:1");
      expect(result.stdout).toContain("apps/desktop/src/jsdoc.ts:1");
      expect(result.stdout).toContain("apps/desktop/src/view.tsx:2");
      expect(result.stdout).toContain("lint-comments: 4 处");
    });
  },
  TIMEOUT,
);

it(
  "只改旧注释旁边的代码不报",
  async () => {
    await withRepo({ [FILE]: "// 旧注释\nexport const a = 1;\nexport const b = 2;\n" }, async (root) => {
      await writeRepoFile(root, FILE, "// 旧注释\nexport const a = 1;\nexport const b = 3;\n");
      const result = await lint(root);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("lint-comments: 0 处");
    });
  },
  TIMEOUT,
);

it(
  "两处改动夹着的旧注释不报，本机 git 设置不影响",
  async () => {
    await withRepo({ [FILE]: "export const a = 1;\n// 旧注释\nexport const b = 2;\n" }, async (root) => {
      await git(root, ["config", "diff.interHunkContext", "10"]);
      await git(root, ["config", "diff.context", "10"]);
      await writeRepoFile(root, FILE, "export const a = 3;\n// 旧注释\nexport const b = 4;\n");
      const result = await lint(root);
      expect(result.stdout).toContain("lint-comments: 0 处");
      expect(result.code).toBe(0);
    });
  },
  TIMEOUT,
);

it(
  "改了带旧行尾注释的那一行要报",
  async () => {
    await withRepo({ [FILE]: "export const a = 1; // 旧行尾\n" }, async (root) => {
      await writeRepoFile(root, FILE, "export const a = 2; // 旧行尾\n");
      const result = await lint(root);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("apps/desktop/src/example.ts:1");
    });
  },
  TIMEOUT,
);

it(
  "改旧多行注释中间一行，行号是改的那一行",
  async () => {
    const base = "/*\n * 旧多行\n * 注释\n */\nexport const a = 1;\n";
    await withRepo({ [FILE]: base }, async (root) => {
      await writeRepoFile(root, FILE, "/*\n * 旧多行\n * 改过的注释\n */\nexport const a = 1;\n");
      const result = await lint(root);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("apps/desktop/src/example.ts:3");
      expect(result.stdout).not.toContain("apps/desktop/src/example.ts:1");
    });
  },
  TIMEOUT,
);

it(
  "字符串、模板字符串、正则和 JSX 文字里的 // 或网址不报",
  async () => {
    await withRepo({ [FILE]: "export const base = 1;\n" }, async (root) => {
      const literals = [
        'export const url = "https://example.com";',
        "export const tpl = `https://example.com/${1}`;",
        "export const re = /https:\\/\\//;",
        'export const slash = "// 不是注释";',
        "export const single = '// 也不是注释';",
        "",
      ].join("\n");
      await writeRepoFile(root, "apps/desktop/src/literals.ts", literals);
      await writeRepoFile(
        root,
        "apps/desktop/src/view.tsx",
        "export function View() {\n  return <div>https://example.com // 不是注释</div>;\n}\n",
      );
      await commit(root, "literals");
      const result = await lint(root);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("lint-comments: 0 处");
    });
  },
  TIMEOUT,
);

it(
  "工具指令和 shebang 放行",
  async () => {
    await withRepo({ [FILE]: "export const base = 1;\n" }, async (root) => {
      const allowed = [
        "// eslint-disable-next-line no-console",
        "// eslint-disable-line no-console",
        "// eslint-disable no-console",
        "// eslint-enable no-console",
        "// @ts-expect-error 需要",
        "// @vitest-environment node",
        "// prettier-ignore",
        "// @vite-ignore",
        "// @__PURE__",
        "// #__PURE__",
        '/// <reference types="node" />',
        "export const a = 1;",
        "",
      ].join("\n");
      await writeRepoFile(root, "apps/desktop/src/allowed.ts", allowed);
      await writeRepoFile(root, "scripts/tool.mjs", "#!/usr/bin/env node\nexport const b = 2;\n");
      await commit(root, "allowed");
      const result = await lint(root);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("lint-comments: 0 处");
    });
  },
  TIMEOUT,
);

it(
  "普通注释中间提到工具指令也报",
  async () => {
    await withRepo({ [FILE]: "export const base = 1;\n" }, async (root) => {
      await writeRepoFile(
        root,
        "apps/desktop/src/mention.ts",
        "// 这里不用 eslint-disable\nexport const a = 1;\n// 提到 @ts-expect-error 也不算\n",
      );
      await commit(root, "mention");
      const result = await lint(root);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("apps/desktop/src/mention.ts:1");
      expect(result.stdout).toContain("apps/desktop/src/mention.ts:3");
      expect(result.stdout).toContain("lint-comments: 2 处");
    });
  },
  TIMEOUT,
);

it(
  "没提交的改动、已暂存和没跟踪的新文件里有注释都报",
  async () => {
    await withRepo({ [FILE]: "export const a = 1;\n" }, async (root) => {
      await writeRepoFile(root, FILE, "export const a = 1;\n// 没提交\nexport const b = 2;\n");
      await writeRepoFile(root, "apps/desktop/src/new-file.ts", "// 没跟踪\nexport const c = 3;\n");
      await writeRepoFile(root, "apps/desktop/src/staged.ts", "// 已暂存\nexport const d = 4;\n");
      await git(root, ["add", "apps/desktop/src/staged.ts"]);
      const result = await lint(root);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("apps/desktop/src/example.ts:2");
      expect(result.stdout).toContain("apps/desktop/src/new-file.ts:1");
      expect(result.stdout).toContain("apps/desktop/src/staged.ts:1");
      expect(result.stdout).toContain("lint-comments: 3 处");
    });
  },
  TIMEOUT,
);

it(
  "带旧注释的文件整个改名不算新写",
  async () => {
    await withRepo({ "apps/desktop/src/old.ts": "// 旧注释\nexport const a = 1;\n" }, async (root) => {
      await git(root, ["config", "diff.renames", "false"]);
      await git(root, ["config", "diff.noprefix", "true"]);
      await git(root, ["config", "color.ui", "always"]);
      await git(root, ["config", "diff.external", "/bin/false"]);
      await git(root, ["mv", "apps/desktop/src/old.ts", "apps/desktop/src/new.ts"]);
      const result = await lint(root);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("lint-comments: 0 处");
    });
  },
  TIMEOUT,
);

it(
  "旧代码连注释搬进新文件要报",
  async () => {
    await withRepo({ "apps/desktop/src/old.ts": "// 旧注释\nexport const a = 1;\n" }, async (root) => {
      await writeRepoFile(root, "apps/desktop/src/copy.ts", "// 旧注释\nexport const a = 1;\n");
      await git(root, ["add", "apps/desktop/src/copy.ts"]);
      const result = await lint(root);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("apps/desktop/src/copy.ts:1");
      expect(result.stdout).not.toContain("apps/desktop/src/old.ts");
    });
  },
  TIMEOUT,
);

it(
  "中文和带空格的文件名报得出来，路径显示正常",
  async () => {
    await withRepo({ [FILE]: "export const base = 1;\n" }, async (root) => {
      await writeRepoFile(root, "apps/desktop/src/中文 文件.ts", "// 中文注释\nexport const a = 1;\n");
      await commit(root, "chinese");
      const result = await lint(root);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("apps/desktop/src/中文 文件.ts:1");
      expect(result.stdout).toContain("lint-comments: 1 处");
    });
  },
  TIMEOUT,
);

it(
  "范围外的文件和 vendor 下的 js 不报",
  async () => {
    await withRepo({ [FILE]: "export const base = 1;\n" }, async (root) => {
      await writeRepoFile(
        root,
        "apps/desktop/src/renderer/skins/bear/vendor/third.js",
        "// 第三方\nexport const a = 1;\n",
      );
      await writeRepoFile(root, "bin/outside.mjs", "// 范围外\nexport const b = 2;\n");
      await writeRepoFile(root, "docs/other/note.ts", "// 不在 docs/wiki\nexport const c = 3;\n");
      await writeRepoFile(root, "apps/desktop/src/readme.md", "// 不是脚本\nexport const d = 4;\n");
      await commit(root, "outside");
      const result = await lint(root);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("lint-comments: 0 处");
    });
  },
  TIMEOUT,
);

it(
  "没有 origin/desktop 报错并说明取不到起点",
  async () => {
    await withRepo({ [FILE]: "// 旧注释\nexport const a = 1;\n" }, async (root) => {
      await git(root, ["update-ref", "-d", "refs/remotes/origin/desktop"]);
      const result = await lint(root);
      expect(result.code).toBe(1);
      const output = result.stdout + result.stderr;
      expect(output).toContain("取不到比较起点");
      expect(output).toContain("origin/desktop");
    });
  },
  TIMEOUT,
);

it(
  "pull_request 用 GITHUB_BASE_REF 当起点",
  async () => {
    await withRepo({ [FILE]: "export const a = 1;\n" }, async (root) => {
      const base = (await git(root, ["rev-parse", "HEAD"])).trim();
      await writeRepoFile(root, FILE, "export const a = 1;\n// PR 新注释\nexport const b = 2;\n");
      const head = await commit(root, "pr");
      await git(root, ["update-ref", "refs/remotes/origin/main", base]);
      await git(root, ["update-ref", "refs/remotes/origin/desktop", head]);
      const result = await lint(root, { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main" });
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("apps/desktop/src/example.ts:2");
      expect(result.stdout).toContain("lint-comments: 1 处");
    });
  },
  TIMEOUT,
);

it(
  "推 desktop 用 before 当起点，只查这次推的",
  async () => {
    await withRepo({ [FILE]: "export const a = 1;\n" }, async (root) => {
      const first = (await git(root, ["rev-parse", "HEAD"])).trim();
      await writeRepoFile(root, FILE, "export const a = 1;\n// 上一次提交的旧注释\nexport const b = 2;\n");
      const second = await commit(root, "second");
      await writeRepoFile(
        root,
        FILE,
        "export const a = 1;\n// 上一次提交的旧注释\nexport const b = 2;\nexport const c = 3;\n",
      );
      const third = await commit(root, "third");
      await git(root, ["update-ref", "refs/remotes/origin/desktop", first]);
      const eventPath = join(root, "event.json");
      await writeFile(eventPath, JSON.stringify({ before: second }), "utf8");
      const clean = await lint(root, {
        GITHUB_EVENT_NAME: "push",
        GITHUB_REF: "refs/heads/desktop",
        GITHUB_EVENT_PATH: eventPath,
      });
      expect(clean.code).toBe(0);
      expect(clean.stdout).toContain("lint-comments: 0 处");
      await writeRepoFile(
        root,
        FILE,
        "export const a = 1;\n// 上一次提交的旧注释\nexport const b = 2;\nexport const c = 3;\n// 这次推的注释\n",
      );
      await commit(root, "fourth");
      await writeFile(eventPath, JSON.stringify({ before: third }), "utf8");
      const dirty = await lint(root, {
        GITHUB_EVENT_NAME: "push",
        GITHUB_REF: "refs/heads/desktop",
        GITHUB_EVENT_PATH: eventPath,
      });
      expect(dirty.code).toBe(1);
      expect(dirty.stdout).toContain("apps/desktop/src/example.ts:5");
      expect(dirty.stdout).toContain("lint-comments: 1 处");
      expect(dirty.stdout).not.toContain("example.ts:2");
    });
  },
  TIMEOUT,
);

it(
  "before 全 0、缺失或不存在时报错",
  async () => {
    await withRepo({ [FILE]: "export const a = 1;\n" }, async (root) => {
      const eventPath = join(root, "event.json");
      await writeFile(eventPath, JSON.stringify({ before: "0".repeat(40) }), "utf8");
      const zeros = await lint(root, {
        GITHUB_EVENT_NAME: "push",
        GITHUB_REF: "refs/heads/desktop",
        GITHUB_EVENT_PATH: eventPath,
      });
      expect(zeros.code).toBe(1);
      expect(zeros.stdout + zeros.stderr).toContain("取不到比较起点");
      await writeFile(eventPath, JSON.stringify({}), "utf8");
      const missing = await lint(root, {
        GITHUB_EVENT_NAME: "push",
        GITHUB_REF: "refs/heads/desktop",
        GITHUB_EVENT_PATH: eventPath,
      });
      expect(missing.code).toBe(1);
      expect(missing.stdout + missing.stderr).toContain("取不到比较起点");
      await writeFile(eventPath, JSON.stringify({ before: "1".repeat(40) }), "utf8");
      const unknown = await lint(root, {
        GITHUB_EVENT_NAME: "push",
        GITHUB_REF: "refs/heads/desktop",
        GITHUB_EVENT_PATH: eventPath,
      });
      expect(unknown.code).toBe(1);
      expect(unknown.stdout + unknown.stderr).toContain("取不到比较起点");
    });
  },
  TIMEOUT,
);

it(
  "推别的分支时按 origin/desktop 比较",
  async () => {
    await withRepo({ [FILE]: "export const a = 1;\n" }, async (root) => {
      await writeRepoFile(root, FILE, "export const a = 1;\n// 新注释\n");
      const result = await lint(root, {
        GITHUB_EVENT_NAME: "push",
        GITHUB_REF: "refs/heads/other",
        GITHUB_EVENT_PATH: "/nonexistent",
      });
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("apps/desktop/src/example.ts:2");
    });
  },
  TIMEOUT,
);

it(
  "语法错误的文件报错并写出文件名",
  async () => {
    await withRepo({ [FILE]: "export const a = 1;\n" }, async (root) => {
      await writeRepoFile(root, FILE, "export const a = ;\n// 注释\n");
      const result = await lint(root);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("apps/desktop/src/example.ts");
      expect(result.stdout).toContain("解析失败");
    });
  },
  TIMEOUT,
);

it(
  "没有任何改动退出 0，旧注释不报",
  async () => {
    await withRepo({ [FILE]: "// 旧注释\nexport const a = 1;\n" }, async (root) => {
      const result = await lint(root);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("lint-comments: 0 处");
    });
  },
  TIMEOUT,
);
