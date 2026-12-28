import type { ReactElement, ReactNode } from "react";
import { ComposerModelContext, type ComposerModel } from "./composer-model.js";
import { StudySlotContext, StudyTabSwitchContext, type StudyTabSwitch } from "./study-slot.js";
import { KeysFocusContext, KeysFocusSourceContext } from "./tiles-context.js";

export function ShellProviders({
  model,
  studySlot,
  studySwitch,
  keysFocus,
  keysFocusSource,
  children,
}: {
  model: ComposerModel;
  studySlot: HTMLDivElement | null;
  studySwitch: StudyTabSwitch;
  keysFocus: number;
  keysFocusSource: string | null;
  children: ReactNode;
}): ReactElement {
  return (
    <KeysFocusContext.Provider value={keysFocus}>
      <KeysFocusSourceContext.Provider value={keysFocusSource}>
        <ComposerModelContext.Provider value={model}>
          <StudySlotContext.Provider value={studySlot}>
            <StudyTabSwitchContext.Provider value={studySwitch}>{children}</StudyTabSwitchContext.Provider>
          </StudySlotContext.Provider>
        </ComposerModelContext.Provider>
      </KeysFocusSourceContext.Provider>
    </KeysFocusContext.Provider>
  );
}
