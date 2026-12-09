/**
 * The message that turns picked raw transcripts into one lecture (#414 3/4).
 *
 * The 科目页「讲义」页签 (4/4) will send this into the course session; the
 * `lecture-notes` skill does the reading and writes the one lecture file.
 * Pure, so the exact wording is testable.
 */
export function lectureNotesPrompt(input: {
  slug: string;
  courseTitle: string;
  paths: readonly string[];
  title: string | null;
}): string {
  const title = input.title ? `，标题「${input.title}」` : "";
  const paths = input.paths.map((path) => `- ${path}`).join("\n");
  return `/skill:lecture-notes 把《${input.courseTitle}》的这几份上课原文整理成一篇讲义${title}：\n${paths}`;
}
