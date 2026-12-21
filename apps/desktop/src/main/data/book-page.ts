import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { bookText, courseBook } from "../../agent/book-text.js";
import type { RunExecFile } from "../../agent/tools/run-script.js";
import type { DataResultFor } from "../../shared/data-protocol.js";

type BookPageResult = DataResultFor<"shelf.pageText">;

const COURSE_RE = /^[a-z0-9][a-z0-9-]*$/;

export async function bookPageText(
  vault: string,
  course: string,
  from: number,
  to: number,
  exec?: RunExecFile,
): Promise<BookPageResult> {
  if (!COURSE_RE.test(course)) {
    return { ok: false, code: "invalid-request", error: "找不到这门课" };
  }
  let courseText: string;
  try {
    courseText = await readFile(join(vault, "wiki", "courses", `${course}.md`), "utf8");
  } catch {
    return { ok: false, code: "invalid-request", error: "找不到这门课" };
  }
  const book = courseBook(courseText);
  if (book === null) {
    return { ok: false, code: "invalid-request", error: "这门课没有链书" };
  }
  const result = await bookText(vault, book, from, to, exec);
  if (!result.ok) {
    return { ok: false, code: "invalid-request", error: result.reason };
  }
  return {
    ok: true,
    data: { book, from, to, label: result.label, text: result.text },
  };
}
