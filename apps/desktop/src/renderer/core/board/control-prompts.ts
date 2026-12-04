/**
 * What the 总控 panel's 书房 buttons say in the chat.
 *
 * The panel never writes the shelf itself (PANEL-PLAN 「改库 / 撤销」): each button
 * asks 总控 in words and 总控 runs the skill. The UI rule is that the agent shows
 * the change in the chat first and writes only after the user agrees, so every
 * prompt ends with `strings.panel.askConfirm`. Pure functions, so they are tested
 * like the rest of the board's view models.
 */

import { strings } from "../strings.js";
import { withActionMarker } from "../chat/action-marker.js";

const BOOK_FILE_EXTENSION = /\.(pdf|epub|mobi|azw3|djvu)$/i;

/**
 * Suggest a book's file name from what the user typed (a title or a pasted path).
 *
 * A pasted path must not become a slug of the whole path, so take the last segment
 * and drop the book extension first. Paired brackets usually hold author / source
 * noise (「(Mark Manson)」「(z-library.sk…)」), so strip them before slugifying.
 */
export function suggestBookSlug(name: string): string {
  let stem = name.trim();
  if (stem.includes("/") || stem.includes("\\") || BOOK_FILE_EXTENSION.test(stem)) {
    stem = stem.split(/[\\/]/).pop() ?? stem;
    stem = stem.replace(BOOK_FILE_EXTENSION, "");
  }
  stem = stem
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/（[^）]*）/g, " ");
  return (
    stem
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "book"
  );
}

/** The book a 书房 row stands for. */
export interface AskBook {
  slug: string;
  /** The book's two-or-three-character short name (「Epp」), used in the fold label. */
  short: string;
}

/** What the 加书 dialog collected. */
export interface AddBookRequest {
  /** 书名，或一个 PDF 路径（用户可以直接粘路径）。 */
  title: string;
  /** 建议的文件名（学根可以改）。 */
  slug: string;
  mode: "self" | "proxy";
  cards: "on" | "off";
  /** Target finish date `YYYY-MM-DD`, or null for none. */
  target: string | null;
}

/** 加书：先写草稿、出预览，用户在右边那张卡上选排法（reading 技能「加书」）。 */
function draftText(request: AddBookRequest): string {
  const mode = request.mode === "proxy" ? "代读" : "自己读";
  const shape =
    "slot: free、pace: segments、一段 ≤ 20 页、按书的难易定一周读哪几天（days）；" +
    `mode: ${request.mode}、cards: ${request.cards}；`;
  const target = request.target === null ? "" : `、target: ${request.target}`;
  return (
    `/skill:reading 加一本书进书房（${mode}）：「${request.title}」，建议文件名 ${request.slug}。` +
    "按 reading 技能「加书」一节做：找原文（不在库里的书文件——PDF、epub 等——直接复制进 raw/books/<文件名>.<原扩展名>，原文件不动；没有登记页就建一个），" +
    `读目录，写草稿 wiki/shelf/.drafts/${request.slug}.md——\n${shape}\n` +
    `写上 reason（一两句大白话：为什么这样切、为什么这几天）${target}。` +
    "然后跑 draft check，有段超过 20 页就改草稿再跑。" +
    "最后只回一句「排好了，在右边那张卡上选一下」——不要贴分段表、命令或路径，也不要替我选排法。"
  );
}

/** 加书: put a book into 书房, read on its own or as a 带读 course. */
export function addBookPrompt(request: AddBookRequest): string {
  // The book is not on the shelf yet, so the marker carries the title the user typed.
  // 选排法在右边那张卡上，聊天里不再确认一遍。
  return withActionMarker(draftText(request), "ask", {
    slug: request.slug,
    title: request.title,
  });
}

/** 改读法: the small menu picked 自读 / 导读 / 换个节奏; 总控 changes the book page the same way. */
export function changeModePrompt(book: AskBook, choice: "self" | "guide" | "pace"): string {
  const head = `/skill:reading 把《${book.short}》（${book.slug}）`;
  const plan = '改完跑 node bookshelf.mjs plan "<库根>" ' + book.slug + " --write 与 index \"<库根>\" --write。";
  const byChoice = {
    self:
      `${head}改成自读：按 reading 技能的新规矩改书页——slot: free、pace: segments（按目录切，一段 ≤ 20 页；` +
      `已读过的段不动、读到哪不变）、days 按书的难易定、写上 reason；${plan}`,
    guide:
      `${head}改成导读：slot: guided、days 用周模板里导读排的那几天、limit: 45、一节一段（不受 20 页限；` +
      `已读过的段不动）；${plan}`,
    pace:
      `${head}换个节奏：先问我一周想读几天、一段大概多少页，再按新规矩改 days 与 ## 分段` +
      `（一段 ≤ 20 页，已读过的段不动），${plan}`,
  } as const;
  return withActionMarker(
    `${byChoice[choice]}回话里别说这本书是哪天排的、哪天开始的（书页的 started 是开读日，不是排的日子）。\n${strings.panel.askConfirm}`,
    "ask",
    {
      slug: book.slug,
      title: book.short,
    },
  );
}

/** 设目标: set or clear the target finish date through `bookshelf.mjs target`. */
export function setTargetPrompt(book: AskBook, date: string | null): string {
  const text =
    date === null
      ? `/skill:reading 清掉《${book.short}》（${book.slug}）的目标日期：` +
        `node bookshelf.mjs target "<库根>" ${book.slug} --clear，之后看进度时不再提目标。`
      : `/skill:reading 给《${book.short}》（${book.slug}）设目标日期 ${date}：` +
        `node bookshelf.mjs target "<库根>" ${book.slug} --date ${date}；` +
        "它只用来对比（list / today 会多出 target、targetLate，告诉我预计哪天读完、比目标晚几天），不为赶目标加页数、不改每天一段的规矩。";
  return withActionMarker(`${text}\n${strings.panel.askConfirm}`, "ask", {
    slug: book.slug,
    title: book.short,
  });
}

/** 暂停: stop a book's schedule — the shelf script, or the 带读 course's plan. */
export function pausePrompt(book: AskBook): string {
  const text =
    `/skill:course 暂停《${book.short}》（${book.slug}）：自读的书用 node bookshelf.mjs pause "<库根>" ${book.slug} ` +
    "（停在当前进度、不再往后排）；如果它是带读课，就按 course 技能改那门课的排期，把之后的带读停掉。恢复时我再说。";
  return withActionMarker(`${text}\n${strings.panel.askConfirm}`, "ask", {
    slug: book.slug,
    title: book.short,
  });
}

/** 恢复: put a paused book back on the schedule. */
export function resumePrompt(book: AskBook): string {
  const text =
    `/skill:course 恢复《${book.short}》（${book.slug}）：自读的书用 node bookshelf.mjs resume "<库根>" ${book.slug} ` +
    "（明天接着读同一段、不跳段）；如果它是带读课，按 course 技能把那门课的带读接着排上。";
  return withActionMarker(`${text}\n${strings.panel.askConfirm}`, "ask", {
    slug: book.slug,
    title: book.short,
  });
}

/** A 上课 row's lesson as the 「⋯」 menu passes it on. */
export interface AskLesson {
  slug: string;
  name: string;
  id: string;
  content: string;
  date: string;
}

/** 学过了: tick the chosen lessons as self-reported (cycle-plan 「学过了，直接勾掉」). */
export function selfReportPrompt(slug: string, name: string, ids: readonly string[]): string {
  const list = ids.join("、");
  const text =
    `/skill:cycle-plan ${name}（${slug}）的 ${list} 我已经学过了，按「学过了，直接勾掉」勾掉：` +
    "记成用户自报、不出验收题，这几节就是我点名的，不用再问我。";
  return withActionMarker(text, "ask", { slug, title: `${name} 学过了 ${list}` });
}

/** 挪到别的日子: 总控 asks for the day first, then changes the plan. */
export function moveLessonPrompt(lesson: AskLesson): string {
  const text =
    `/skill:course 把 ${lesson.name}（${lesson.slug}）${lesson.id}「${lesson.content}」（现在排在 ${lesson.date}）挪到别的日子：` +
    "先问我挪到哪天，说定后按「改计划」改。";
  return withActionMarker(`${text}\n${strings.panel.askConfirm}`, "ask", {
    slug: lesson.slug,
    title: `${lesson.name} ${lesson.id} 挪日子`,
  });
}

/** 代读「写今天的要点」: today's proxy digest, written only after this click. */
export function digestTodayPrompt(book: AskBook): string {
  const text =
    `/skill:reading 给《${book.short}》（${book.slug}）写今天的要点：按 reading 技能「代读：写今天的要点」一节做，` +
    "先跑 digest next 取今天这段，读原文后写要点四栏并 digest save 进书页；对话里只回一两句，不贴全文。";
  return withActionMarker(text, "ask", { slug: book.slug, title: `${book.short} 写今天的要点` });
}

/** 这节讲什么: a short answer from the course page and the book; nothing is written. */
export function askLessonPrompt(lesson: AskLesson): string {
  const text =
    `${lesson.name}（${lesson.slug}）${lesson.id}「${lesson.content}」这节讲什么？` +
    "看课程页的排期与完成条件，用三五句说清要学会什么、为什么排在这里；只回答，不改任何文件。";
  return withActionMarker(text, "ask", { slug: lesson.slug, title: `${lesson.name} ${lesson.id} 讲什么` });
}
