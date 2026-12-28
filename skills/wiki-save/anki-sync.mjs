#!/usr/bin/env node
// Xuegen 卡片直连 AnkiConnect：把 <知识目录>/flashcards/ 里没有 <!--ID:--> 的卡片块写进 Anki，
// 并在块内 END 前回填 ID（Obsidian_to_Anki 以后再扫会因已有 ID 跳过，格式保持兼容）。
// 无第三方依赖（AnkiConnect 用全局 fetch）。<vault> 为 Wiki 库根目录（含 wiki/ 子目录）；
// 知识目录 = wiki/knowledge（与 flashcards.mjs 同一约定）。
//   node anki-sync.mjs push <vault> [--dry-run] [--json] [--url http://127.0.0.1:8765]
// 写回 ID 的卡片页各记一笔 jj（库是 jj 仓库时），失败不阻断。
// 沙盒内直连 127.0.0.1:8765 会被 seatbelt 拦下（NO_PROXY 含 127.0.0.1，只有代理端口被放行），
// 所以进程里有 HTTP_PROXY / http_proxy 且目标是本机地址时，不用 fetch，改经代理发
// HTTP 正向代理的绝对 URL POST（见 postViaProxy）；没有代理变量时照旧直连。
import { request as httpRequest } from "node:http";
import { readFile, writeFile, readdir, rename } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { jjCommit } from "../course/close/jj.mjs";

const START_RE = /^START\s*$/;
const END_RE = /^END\s*$/;
const ID_RE = /<!--ID:\s*(\d+)\s*-->/;
const BACK_RE = /^Back:\s*/;
// 页头关键字：`TARGET DECK` / `FILE TAGS` 的取值不能是这些行本身。
const CONTROL_LINES = new Set(["TARGET DECK", "FILE TAGS", "START", "END"]);
const DEFAULT_URL = "http://127.0.0.1:8765";
const LOCAL_ANKI_URL = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/;
const ANKI_TIMEOUT_MS = 10_000;
// 牌组以此前缀开头时，把它们设到预设「书房」上（该预设挂在同名牌组下）。
const STUDY_PREFIX = "书房::";
const STUDY_PRESET_DECK = "书房";

function fail(message) {
  process.stderr.write(`anki-sync: ${message}\n`);
  process.exit(1);
}

export function resolveAnkiUrl(urlOption, env) {
  const override = env.XUEGEN_ANKI_URL;
  if (override === undefined || override === "") {
    return typeof urlOption === "string" ? urlOption : DEFAULT_URL;
  }
  if (!LOCAL_ANKI_URL.test(override)) {
    throw new Error("XUEGEN_ANKI_URL 不是本机地址（要写成 http://127.0.0.1:<端口>），没有同步");
  }
  if (typeof urlOption === "string" && urlOption !== override) {
    throw new Error("已设 XUEGEN_ANKI_URL，--url 不能指向别的地址，没有同步");
  }
  return override;
}

function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    const body = token.slice(2);
    if (body.includes("=")) {
      const eq = body.indexOf("=");
      options[body.slice(0, eq)] = body.slice(eq + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      options[body] = true;
    } else {
      options[body] = next;
      i += 1;
    }
  }
  return { positional, options };
}

function wikiDir(vault) {
  return join(vault, "wiki");
}

// 知识目录：wiki/knowledge。
function knowledgeDir(vault) {
  return join(wikiDir(vault), "knowledge");
}

function requireVault(vault) {
  const dir = wikiDir(vault);
  if (!existsSync(dir)) fail(`不是 Wiki 库根目录：${vault}（缺少 wiki/ 子目录）`);
  return dir;
}

async function writeAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, text, "utf8");
  await rename(tmp, file);
}

/** 递归收集目录下所有 .md 文件的绝对路径。 */
async function walkMarkdown(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walkMarkdown(full)));
    else if (entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

/** 跳过空行后的下一行，但停在后栅关键字上（避免把 `FILE TAGS` 当成牌组名）。 */
function nextValueLine(lines, from) {
  for (let i = from; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === "") continue;
    if (CONTROL_LINES.has(line.trim())) return null;
    return line;
  }
  return null;
}

function nextNonEmpty(lines, from) {
  for (let i = from; i < lines.length; i += 1) {
    if (lines[i].trim() !== "") return lines[i];
  }
  return null;
}

/**
 * 解析一个卡片页：整页一个牌组（`TARGET DECK` 下一非空行，没有则 "Default"）、
 * 可选 `FILE TAGS`（下一非空行，空格分隔），以及全部 START…END 块。
 *
 * 每块：type 为 START 下一行的笔记类型名；front 为类型行之后到 `Back:` 行之前；
 * back 为 `Back:` 行去前缀后到块内 `<!--ID` 行或 END 之前（无 `Back:` 行时为 null）；
 * id 为块内或紧随 END 后（允许空行）的 `<!--ID: 数字-->`，没有为 null。
 * start/end 是 START、END 所在行号（0 起）。忽略 STARTI/ENDI、DELETE、FROZEN。
 *
 * 块内缺 END（到了下一个 START 或文件结尾）时，这块绝不并进下一块：记进 `broken`
 * （`{ start, error: "缺少 END", front, id }`），从那个 START 继续解析。
 */
export function parseCardPage(text) {
  const lines = text.split("\n");
  let deck = "Default";
  let tags = [];
  const blocks = [];
  const broken = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === "TARGET DECK") {
      const value = nextValueLine(lines, i + 1);
      if (value !== null) deck = value.trim();
      continue;
    }
    if (line.trim() === "FILE TAGS") {
      const value = nextValueLine(lines, i + 1);
      if (value !== null) tags = value.trim().split(/\s+/);
      continue;
    }
    if (!START_RE.test(line.trim())) continue;

    // 找本块的 END：先遇到下一个 START 就说明本块缺 END（不能吃下一块的 END）。
    let end = -1;
    let nextStart = -1;
    for (let j = i + 1; j < lines.length; j += 1) {
      const later = lines[j].trim();
      if (END_RE.test(later)) {
        end = j;
        break;
      }
      if (START_RE.test(later)) {
        nextStart = j;
        break;
      }
    }
    if (end === -1) {
      const stop = nextStart === -1 ? lines.length : nextStart;
      const inner = lines.slice(i + 1, stop);
      const parts = blockParts(inner);
      const idInBlock = inner.find((l) => ID_RE.test(l));
      const id = idInBlock === undefined ? null : idInBlock.match(ID_RE)[1];
      broken.push({ start: i, error: "缺少 END", front: parts.front, id });
      if (nextStart === -1) break;
      i = nextStart - 1; // 外层 +1 正好落在那个 START 上
      continue;
    }
    const inner = lines.slice(i + 1, end);
    const idInBlock = inner.find((l) => ID_RE.test(l));
    const after = nextNonEmpty(lines, end + 1);
    const idLine = idInBlock ?? (after !== null && ID_RE.test(after) ? after : undefined);
    const id = idLine === undefined ? null : idLine.match(ID_RE)[1];
    blocks.push({ start: i, end, ...blockParts(inner), id });
    i = end;
  }
  return { deck, tags, blocks, broken };
}

/** 块内行（START 与 END 之间）→ 类型、正面、背面。 */
function blockParts(inner) {
  const type = inner.length > 0 ? inner[0].trim() : "";
  const backLineAt = inner.findIndex((l) => BACK_RE.test(l));
  const idLineAt = inner.findIndex((l) => ID_RE.test(l));
  const frontEnd = backLineAt === -1 ? (idLineAt === -1 ? inner.length : idLineAt) : backLineAt;
  const front = inner.slice(1, frontEnd).join("\n").trim();
  let back = null;
  if (backLineAt !== -1) {
    const rest = [inner[backLineAt].replace(BACK_RE, "")];
    const backEnd = idLineAt === -1 || idLineAt < backLineAt ? inner.length : idLineAt;
    rest.push(...inner.slice(backLineAt + 1, backEnd));
    back = rest.join("\n").trim();
  }
  return { type, front, back };
}

function ankiMarkup(text) {
  return text
    .replace(/\$\$([\s\S]+?)\$\$/g, "\\[$1\\]")
    .replace(/\$([^$\n]+?)\$/g, "\\($1\\)")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\n/g, "<br>");
}

function escapeAnkiHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function toAnkiHtml(text) {
  return ankiMarkup(escapeAnkiHtml(text));
}

function legacyFrontKey(text) {
  return String(text)
    .replace(/&nbsp;/gi, "")
    .replace(/\s+/g, "")
    .normalize("NFC");
}

/**
 * 正面归一键：去掉 HTML 标签、还原常见实体、再去掉所有空白。
 * 用来比较「Markdown 里这块的正面」与「Anki 里已有笔记的正面」（后者是 HTML，
 * 存进来时常被换成 <code>/<b>/<br> 或多了 &nbsp;）。Markdown 一侧先过 toAnkiHtml。
 */
export function normalizeFront(text) {
  const entities = { nbsp: " ", lt: "<", gt: ">", quot: '"', amp: "&" };
  return String(text)
    .replace(/<[^>]*>/g, "")
    .replace(/&(nbsp|lt|gt|quot|amp);/gi, (_, name) => entities[name.toLowerCase()])
    .replace(/\s+/g, "");
}

/**
 * 在指定块的 END 前各插一行 `<!--ID: <id>-->`，返回新文本（不改动其他行）。
 * 已有 ID 的块跳过（重复插入会留下两个 ID，插件以后扫会当成两张卡）。
 * 同一页多块时按块各自的 END 行号定位，夹在中间的已同步块不受影响。
 */
export function insertIds(text, pairs) {
  const lines = text.split("\n");
  const { blocks } = parseCardPage(text);
  const inserts = new Map();
  for (const { blockIndex, id } of pairs) {
    const block = blocks[blockIndex];
    if (block === undefined || block.id !== null) continue;
    const list = inserts.get(block.end) ?? [];
    list.push(id);
    inserts.set(block.end, list);
  }
  if (inserts.size === 0) return text;
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (inserts.has(i)) for (const id of inserts.get(i)) out.push(`<!--ID: ${id}-->`);
    out.push(lines[i]);
  }
  return out.join("\n");
}

/**
 * 经 HTTP 正向代理发一个 POST：请求行是完整目标 URL，Host 头写目标主机。
 * signal 与 fetch 的同款：abort 时底层 request 被销毁、Promise 以 AbortError 拒绝。
 */
function postViaProxy(proxyUrl, targetUrl, bodyText, signal) {
  return new Promise((resolvePromise, rejectPromise) => {
    const proxy = new URL(proxyUrl);
    const target = new URL(targetUrl);
    const headers = {
      Host: target.host,
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(bodyText),
    };
    // 沙盒代理按 URL 里的凭据认连接（user 还编码了命令 id，放行清单靠它匹配）。
    if (proxy.username !== "" || proxy.password !== "") {
      headers["Proxy-Authorization"] =
        `Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString("base64")}`;
    }
    const req = httpRequest(
      {
        host: proxy.hostname,
        port: proxy.port,
        method: "POST",
        path: targetUrl,
        headers,
        signal,
      },
      (response) => {
        let data = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          data += chunk;
        });
        response.on("end", () => resolvePromise({ status: response.statusCode, body: data }));
      },
    );
    req.on("error", rejectPromise);
    req.write(bodyText);
    req.end();
  });
}

/**
 * AnkiConnect 单次调用：超时或 error 字段都抛错。
 * 有 HTTP_PROXY 且目标是本机地址时经代理发（沙盒里直连本机端口被拦，见文件头）；
 * 否则照旧 fetch。两条分支的语义一致：abort 拒绝、响应 JSON 的 error 字段抛错。
 */
async function invoke(url, action, params = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ANKI_TIMEOUT_MS);
  const bodyText = JSON.stringify({ action, params, version: 6 });
  try {
    const proxy = process.env.HTTP_PROXY ?? process.env.http_proxy;
    const local = url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost");
    const body =
      proxy && local
        ? JSON.parse((await postViaProxy(proxy, url, bodyText, controller.signal)).body)
        : await (
            await fetch(url, { method: "POST", body: bodyText, signal: controller.signal })
          ).json();
    if (body.error) throw new Error(String(body.error));
    return body.result;
  } finally {
    clearTimeout(timer);
  }
}

function short(text) {
  const flat = String(text).replace(/\s+/g, " ").trim();
  return flat.length > 60 ? `${flat.slice(0, 60)}…` : flat;
}

function localDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function relativeToVault(vault, file) {
  const prefix = `${resolve(vault)}/`;
  const full = resolve(file);
  return full.startsWith(prefix) ? full.slice(prefix.length) : full;
}

/**
 * 卡片页 → 待处理项分类：Basic 且没缺正/背面的进 pending，其余进 skipped/failed。
 * 缺 END 的块（parsed.broken）直接进 failed；块序号按文档顺序数，缺 END 的块也占一个号，
 * 所以「第 N 块」与文件里第 N 个 START 一致。
 */
function classifyPage(file, parsed) {
  const pending = [];
  const skipped = [];
  const failed = [];
  const ordered = [
    ...parsed.blocks.map((block, index) => ({ start: block.start, index })),
    ...parsed.broken.map((broken) => ({ start: broken.start, broken })),
  ].sort((a, b) => a.start - b.start);
  ordered.forEach((entry, ordinal) => {
    if (entry.broken !== undefined) {
      failed.push({
        file,
        block: ordinal + 1,
        deck: parsed.deck,
        front: short(entry.broken.front),
        error: entry.broken.error,
      });
      return;
    }
    const { index } = entry;
    const block = parsed.blocks[index];
    if (block.id !== null) return;
    const ref = { file, block: ordinal + 1, deck: parsed.deck, front: short(block.front) };
    if (block.type !== "Basic") {
      skipped.push({ ...ref, type: block.type });
      return;
    }
    if (block.front === "") {
      failed.push({ ...ref, error: "正面为空" });
      return;
    }
    if (block.back === null) {
      failed.push({ ...ref, error: "缺少 Back: 行" });
      return;
    }
    if (block.back === "") {
      failed.push({ ...ref, error: "背面为空" });
      return;
    }
    pending.push({ index, ...ref });
  });
  return { pending, skipped, failed };
}

/**
 * 给书房牌组设预设「书房」：预设挂在名为「书房」的牌组上。
 * 没有该牌组（或取不到预设）时返回 true，由输出报告 presetMissing。
 */
async function setupStudyPreset(url, decks) {
  const studyDecks = decks.filter((deck) => deck.startsWith(STUDY_PREFIX));
  if (studyDecks.length === 0) return false;
  try {
    const config = await invoke(url, "getDeckConfig", { deck: STUDY_PRESET_DECK });
    if (typeof config?.id !== "number") return true;
    for (const deck of studyDecks) {
      await invoke(url, "setDeckConfigId", { decks: [deck], configId: config.id });
    }
    return false;
  } catch {
    return true;
  }
}

async function commandPush(vault, options) {
  const url = resolveAnkiUrl(options.url, process.env);
  const dryRun = options["dry-run"] === true;

  const files = await walkMarkdown(join(knowledgeDir(vault), "flashcards"));
  const pages = [];
  const skipped = [];
  const failed = [];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    const parsed = parseCardPage(text);
    const rel = relativeToVault(vault, file);
    const page = { file, rel, text, parsed, ...classifyPage(rel, parsed) };
    skipped.push(...page.skipped);
    failed.push(...page.failed);
    pages.push(page);
  }
  const decks = [...new Set(pages.flatMap((page) => page.pending.map((item) => item.deck)))].sort();

  const result = {
    added: 0,
    linked: [],
    duplicates: [],
    failed,
    skipped,
    decks,
    presetMissing: false,
  };

  if (dryRun) {
    result.dryRun = true;
    result.pending = pages.flatMap((page) =>
      page.pending.map((item) => ({ ...item, back: short(page.parsed.blocks[item.index].back) })),
    );
    output(options, result, () => renderDryRun(result));
    return;
  }

  const total = pages.reduce((sum, page) => sum + page.pending.length, 0);
  if (total > 0) {
    try {
      await invoke(url, "version");
    } catch {
      fail("连不上 Anki：请打开 Anki 并确认装了 AnkiConnect");
    }
  }

  const fieldNames = total === 0 ? null : await invoke(url, "modelFieldNames", { modelName: "Basic" });
  if (total > 0 && (!Array.isArray(fieldNames) || fieldNames.length < 2)) {
    fail(`Anki 的 Basic 笔记类型字段不足：${JSON.stringify(fieldNames)}`);
  }
  const [frontField, backField] = fieldNames ?? [];

  // 库里已写过的 ID：已有的块，加上本次刚分配 / 回填的。回填前先排除它们，
  // 免得两个块抢同一张 Anki 笔记（同一 ID 写两处，插件以后扫会当成重复）。
  const usedIds = new Set();
  for (const page of pages) {
    for (const block of page.parsed.blocks) if (block.id !== null) usedIds.add(String(block.id));
    // 缺 END 的块里如果已经写了 ID，它占的笔记也不能再关联给别的块（否则同一 ID 写两处）。
    for (const item of page.parsed.broken) if (item.id !== null) usedIds.add(String(item.id));
  }
  // 牌组 → 正面归一键 → [noteId]，每牌组至多查一次（重复卡才查，懒加载）。
  const deckIndex = new Map();
  const deckIdCache = new Map();
  let legacyIndexPromise = null;

  async function deckNoteIds(deck) {
    if (deckIdCache.has(deck)) return deckIdCache.get(deck);
    const pending = invoke(url, "findNotes", { query: `deck:"${deck}"` }).then(
      (found) =>
        new Set(
          (Array.isArray(found) ? found : []).map(Number).filter((id) => Number.isFinite(id)),
        ),
    );
    deckIdCache.set(deck, pending);
    return pending;
  }

  async function existingNotes(deck) {
    if (deckIndex.has(deck)) return deckIndex.get(deck);
    const index = new Map();
    deckIndex.set(deck, index);
    const noteIds = [...(await deckNoteIds(deck))];
    if (noteIds.length === 0) return index;
    const infos = await invoke(url, "notesInfo", { notes: noteIds });
    for (const info of Array.isArray(infos) ? infos : []) {
      const value = info?.fields?.[frontField]?.value;
      if (typeof value !== "string") continue;
      const key = normalizeFront(value);
      const list = index.get(key) ?? [];
      list.push(Number(info.noteId));
      index.set(key, list);
    }
    return index;
  }

  async function legacyNotes() {
    if (legacyIndexPromise === null) {
      legacyIndexPromise = (async () => {
        const index = new Map();
        const found = await invoke(url, "findNotes", { query: 'note:"Basic"' });
        const noteIds = (Array.isArray(found) ? found : [])
          .map(Number)
          .filter((id) => Number.isFinite(id));
        for (let start = 0; start < noteIds.length; start += 200) {
          const infos = await invoke(url, "notesInfo", { notes: noteIds.slice(start, start + 200) });
          for (const info of Array.isArray(infos) ? infos : []) {
            const value = info?.fields?.[frontField]?.value;
            if (typeof value !== "string") continue;
            const key = legacyFrontKey(value);
            const list = index.get(key) ?? [];
            list.push(Number(info.noteId));
            index.set(key, list);
          }
        }
        return index;
      })();
    }
    return legacyIndexPromise;
  }

  function linkOrDuplicate(item, inserted, candidates, deckIds) {
    const available = candidates.filter((id) => !usedIds.has(String(id)));
    const linkedId = available.length === 1 && deckIds.has(available[0]) ? available[0] : null;
    if (linkedId === null) {
      result.duplicates.push({ file: item.file, block: item.block, deck: item.deck, front: item.front });
      return;
    }
    usedIds.add(String(linkedId));
    inserted.push({ blockIndex: item.index, id: linkedId });
    result.linked.push({
      file: item.file,
      block: item.block,
      deck: item.deck,
      front: item.front,
      id: linkedId,
    });
  }

  for (const deck of decks) {
    await invoke(url, "createDeck", { deck });
  }
  result.presetMissing = await setupStudyPreset(url, decks);

  const written = [];
  for (const page of pages) {
    const inserted = [];
    for (const item of page.pending) {
      const block = page.parsed.blocks[item.index];
      const legacyHtml = ankiMarkup(block.front);
      const frontHtml = toAnkiHtml(block.front);
      if (legacyHtml !== frontHtml) {
        try {
          const index = await legacyNotes();
          const candidates = index.get(legacyFrontKey(legacyHtml)) ?? [];
          if (candidates.length > 0) {
            const available = candidates.filter((id) => !usedIds.has(String(id)));
            const deckIds = available.length === 1 ? await deckNoteIds(item.deck) : new Set();
            linkOrDuplicate(item, inserted, candidates, deckIds);
            continue;
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          failed.push({ file: item.file, block: item.block, deck: item.deck, front: item.front, error: message });
          continue;
        }
      }
      const note = {
        deckName: item.deck,
        modelName: "Basic",
        fields: { [frontField]: frontHtml, [backField]: toAnkiHtml(block.back) },
        tags: ["xuegen", ...page.parsed.tags],
        options: { allowDuplicate: false },
      };
      try {
        const noteId = await invoke(url, "addNote", { note });
        inserted.push({ blockIndex: item.index, id: noteId });
        usedIds.add(String(noteId));
        result.added += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!/duplicate/i.test(message)) {
          failed.push({ file: item.file, block: item.block, deck: item.deck, front: item.front, error: message });
          continue;
        }
        // duplicate：Anki 里已有这张卡（常见于早期 Obsidian_to_Anki 只送卡没回填 ID）。
        // 正面归一后唯一匹配、且该 ID 没被库里别的块用过，就回填它，不再当重复。
        try {
          const index = await existingNotes(item.deck);
          const key = normalizeFront(frontHtml);
          const candidates = index.get(key) ?? [];
          const deckIds = await deckNoteIds(item.deck);
          linkOrDuplicate(item, inserted, candidates, deckIds);
        } catch {
          linkOrDuplicate(item, inserted, [], new Set());
        }
      }
    }
    if (inserted.length > 0) {
      await writeAtomic(page.file, insertIds(page.text, inserted));
      written.push(page.rel);
    }
  }

  // 写回 ID 的卡片页各记一笔 jj：库不是 jj 仓库或 jj 失败都不阻断（返回 "skipped"/"failed: …"）。
  result.committed = jjCommit(vault, `卡片 ${localDate()}`, written);

  output(options, result, () => renderResult(result, written.length > 0));
}

function renderDryRun(result) {
  const lines = [`将同步 ${result.pending.length} 张卡`];
  for (const item of result.pending) {
    lines.push(`  ${item.deck} ← ${item.file} 第${item.block}块：${item.front}`);
  }
  if (result.failed.length > 0) lines.push(`失败 ${result.failed.length}：`);
  for (const item of result.failed) lines.push(`  失败：${item.file} 第${item.block}块「${item.front}」${item.error}`);
  return `${lines.join("\n")}${renderTail(result)}`;
}

function renderResult(result, wrotePages) {
  const lines = [
    `新增 ${result.added}｜关联 ${result.linked.length}｜重复 ${result.duplicates.length}｜失败 ${result.failed.length}｜跳过 ${result.skipped.length}`,
  ];
  for (const item of result.linked) lines.push(`关联：${item.file} 第${item.block}块「${item.front}」→ ${item.id}`);
  for (const item of result.duplicates) lines.push(`重复：${item.file} 第${item.block}块「${item.front}」`);
  for (const item of result.failed) lines.push(`失败：${item.file} 第${item.block}块「${item.front}」${item.error}`);
  for (const item of result.skipped) lines.push(`跳过（${item.type}）：${item.file} 第${item.block}块「${item.front}」`);
  return `${lines.join("\n")}${renderTail(result)}${commitNote(result.committed, wrotePages)}`;
}

// 文字输出尾巴：committed 非 ok 且这次真写过页时补一行原因；ok、或没写过页（skipped）时不加。
function commitNote(committed, wrotePages) {
  if (committed === "ok") return "";
  if (committed === "skipped" && !wrotePages) return "";
  const reason =
    committed === "skipped" ? "库不是 jj 仓库" : String(committed).replace(/^failed:\s*/, "");
  return `\n（没有记进 jj：${reason}）`;
}

function renderTail(result) {
  const lines = [];
  if (result.decks.length > 0) lines.push(`牌组：${result.decks.join("、")}`);
  if (result.presetMissing) lines.push(`提示：Anki 里没有「${STUDY_PRESET_DECK}」牌组，${STUDY_PREFIX}* 未设预设`);
  return lines.length === 0 ? "" : `\n${lines.join("\n")}`;
}

function output(options, data, render) {
  if (options.json) {
    process.stdout.write(`${JSON.stringify(data)}\n`);
    return;
  }
  process.stdout.write(`${typeof render === "function" ? render() : render}\n`);
}

function usage() {
  return [
    "Xuegen 卡片直连 AnkiConnect（anki-sync）",
    "",
    "用法：",
    "  node anki-sync.mjs push <vault> [--dry-run] [--json] [--url http://127.0.0.1:8765]",
    "",
    "<vault> 为 Wiki 库根目录（须含 wiki/ 子目录）；知识目录 = wiki/knowledge。",
    "push：把 <知识目录>/flashcards/ 下没有 <!--ID:--> 的 Basic 块写进 Anki，ID 回填到块内。",
    "      Anki 里已有同一张卡（addNote 报 duplicate）时，按正面唯一匹配回填那张卡的 ID（输出里记「关联」）。",
    "      块缺 END（下一个 START 前或文件末尾没 END）不进 Anki，列进 failed（错误为「缺少 END」）。",
    "      写回 ID 的卡片页各记一笔 jj（库是 jj 仓库时），失败不阻断。",
    "--dry-run 只列出要同步的卡，不连 Anki、不写文件。",
    "设了 XUEGEN_ANKI_URL（仅本机 http://127.0.0.1:<端口> 或 http://localhost:<端口>）就只连它，--url 指向别处或地址不合法会报错退出。",
  ].join("\n");
}

async function main() {
  const raw = process.argv.slice(2);
  if (raw.length === 0 || raw[0] === "--help" || raw[0] === "-h") {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const command = raw[0];
  const { positional, options } = parseArgs(raw.slice(1));
  if (command === "push") {
    const vault = resolve(positional[0] ?? fail("push 需要 vault 路径"));
    requireVault(vault);
    await commandPush(vault, options);
  } else {
    fail(`未知命令：${command}`);
  }
}

// 只在直接运行时执行 main；测试 import 纯函数不触发副作用。
// 两边都取真实路径再比：经符号链接调用（~/.xuegen/app、/tmp → /private/tmp）时
// argv[1] 与 import.meta.url 字面不同，只比字面路径会静默不执行。
function isMain() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isMain()) {
  main().catch((error) => {
    fail(error instanceof Error ? error.message : String(error));
  });
}
