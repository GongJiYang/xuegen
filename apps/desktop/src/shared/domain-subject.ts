/** One subject row of `domain.mjs subjects --json`. */
export interface DomainSubject {
  id: string;
  title: string;
  pages: number;
  terms: number;
  hasSummary: boolean;
  /** The newest lesson that saved pages here: 「离散数学 D5」, its date, and how many concept pages it saved; null when none. */
  latest: { label: string; date: string; pages: number } | null;
  /** Course slugs this subject page links with `[[courses/<slug>]]`; the sidebar files those courses here. */
  courses: string[];
  former?: string[];
}
