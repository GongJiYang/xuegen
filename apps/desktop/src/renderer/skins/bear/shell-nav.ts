import type { NavPage } from "../../core/nav/use-nav-page.js";
import type { ShellNav } from "./tiles-context.js";

export interface ShellNavInput {
  goPage(page: NavPage): void;
  setSubjectId(id: string): void;
  setSubjectTab(tab: "chapters" | "concepts" | "structure" | "lectures" | "ask" | "materials" | undefined): void;
  setSubjectNonce(update: (count: number) => number): void;
  openKeys(): void;
  onOpenBook?: ((slug: string, short: string) => void) | undefined;
  onPrompt: (text: string) => void;
  guardOpenSubject?: ((subjectId: string, proceed: () => void) => void) | undefined;
}

export function shellNavOf(input: ShellNavInput): ShellNav {
  const { goPage, setSubjectId, setSubjectTab, setSubjectNonce, openKeys, onOpenBook, onPrompt, guardOpenSubject } = input;
  return {
    openSubject: (id, tab) => {
      const proceed = (): void => {
        setSubjectId(id);
        setSubjectTab(tab);
        setSubjectNonce((count) => count + 1);
        goPage("subject");
      };
      if (guardOpenSubject === undefined) proceed();
      else guardOpenSubject(id, proceed);
    },
    openChat: () => goPage("session"),
    openLearning: () => goPage("learning"),
    openKeys,
    askControl: (text: string) => {
      goPage("session");
      onPrompt(text);
    },
    ...(onOpenBook === undefined
      ? {}
      : {
          openBook: (slug: string, short: string) => {
            onOpenBook(slug, short);
            goPage("session");
          },
        }),
  };
}
