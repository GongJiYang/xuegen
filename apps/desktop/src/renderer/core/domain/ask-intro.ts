/** 问答会话顶上的范围一行和空会话的三个问法（ask-1207 ①）。 */
import type { DomainGlossary } from "@shared/data-protocol.js";

export interface AskIntroProps {
  /** 科目名（「编程语言与编程范式」）。 */
  title: string;
  /** 科目 id（「discrete-math」）：「知识点表 →」打开这一科的知识点页签。 */
  subjectId: string;
  /** 「按库里 15 个知识点回答；库外的会在开头说明。」词表还没读到时为 null（只显示「只答这一科」小标）。 */
  scope: string | null;
  /** 0–3 个问法；会话里已经有消息时传 []。 */
  suggestions: string[];
  /** 还没问过（显示空状态）。 */
  empty: boolean;
  onAsk(text: string): void;
}

/** A name without its 「CTM：」-style course prefix, or null when nothing is left. */
function plain(name: string): string | null {
  const stripped = name.replace(/^[^：:]+[：:]\s*/, "").trim();
  return stripped === "" ? null : stripped;
}

/** 新到旧的知识点名（去掉「CTM：」这类前缀、去重）→ 最多三个问法。 */
export function askSuggestions(terms: string[]): string[] {
  const names: string[] = [];
  for (const term of terms) {
    const name = plain(term);
    if (name !== null && !names.includes(name)) names.push(name);
  }
  const [p0, p1, p2, p3] = names;
  const out: string[] = [];
  if (p0 !== undefined) out.push(`${p0}是什么意思？`);
  // 页名本身已经是「A 与 B」时，再和别的页拼成「A 与 B 和 C」读不通，改问它自己有什么区别。
  if (p1 !== undefined && /[与和及、]/.test(p1)) out.push(`${p1}有什么区别？`);
  else if (p1 !== undefined && p2 !== undefined) out.push(`${p1}和${p2}差在哪？`);
  if (p3 !== undefined) out.push(`${p3}解决了什么问题？`);
  return out;
}

/** The subject's concept pages, newest group first, then the ungrouped tail. */
export function glossaryTerms(glossary: DomainGlossary): string[] {
  const entries = [...glossary.groups.flatMap((group) => group.terms), ...glossary.other];
  const paths = new Set<string>();
  const names: string[] = [];
  for (const entry of entries) {
    if (entry.kind !== "page" || paths.has(entry.path)) continue;
    paths.add(entry.path);
    names.push(entry.term);
  }
  return names;
}
