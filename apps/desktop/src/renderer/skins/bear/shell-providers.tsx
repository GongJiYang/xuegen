import type { ReactElement, ReactNode } from "react";
import { ComposerModelContext, type ComposerModel } from "./composer-model.js";
import { StudySlotContext, StudyTabSwitchContext, type StudyTabSwitch } from "./study-slot.js";
import {
  KeysFocusContext,
  KeysFocusHandledContext,
  KeysFocusMarkHandledContext,
  KeysFocusSourceContext,
} from "./tiles-context.js";

export function ShellProviders({
  model,
  studySlot,
  studySwitch,
  keysFocus,
  keysFocusSource,
  keysFocusHandled,
  markKeysFocusHandled,
  children,
}: {
  model: ComposerModel;
  studySlot: HTMLDivElement | null;
  studySwitch: StudyTabSwitch;
  keysFocus: number;
  keysFocusSource: string | null;
  keysFocusHandled: boolean;
  markKeysFocusHandled: (request: number) => void;
  children: ReactNode;
}): ReactElement {
  return (
    <KeysFocusContext.Provider value={keysFocus}>
      <KeysFocusSourceContext.Provider value={keysFocusSource}>
        <KeysFocusHandledContext.Provider value={keysFocusHandled}>
          <KeysFocusMarkHandledContext.Provider value={markKeysFocusHandled}>
            <ComposerModelContext.Provider value={model}>
              <StudySlotContext.Provider value={studySlot}>
                <StudyTabSwitchContext.Provider value={studySwitch}>{children}</StudyTabSwitchContext.Provider>
              </StudySlotContext.Provider>
            </ComposerModelContext.Provider>
          </KeysFocusMarkHandledContext.Provider>
        </KeysFocusHandledContext.Provider>
      </KeysFocusSourceContext.Provider>
    </KeysFocusContext.Provider>
  );
}
