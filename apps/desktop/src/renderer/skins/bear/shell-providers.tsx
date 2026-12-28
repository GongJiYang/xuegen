import type { ReactElement, ReactNode } from "react";
import { ComposerModelContext, type ComposerModel } from "./composer-model.js";
import { StudySlotContext, StudyTabSwitchContext, type StudyTabSwitch } from "./study-slot.js";
import {
  KeysFocusContext,
  KeysFocusHandledContext,
  KeysFocusMarkHandledContext,
  KeysFocusTargetContext,
} from "./tiles-context.js";
import type { KeysTarget } from "./use-keys-focus.js";

export function ShellProviders({
  model,
  studySlot,
  studySwitch,
  keysFocus,
  keysFocusTarget,
  keysFocusHandled,
  markKeysFocusHandled,
  children,
}: {
  model: ComposerModel;
  studySlot: HTMLDivElement | null;
  studySwitch: StudyTabSwitch;
  keysFocus: number;
  keysFocusTarget: KeysTarget | null;
  keysFocusHandled: boolean;
  markKeysFocusHandled: (request: number) => void;
  children: ReactNode;
}): ReactElement {
  return (
    <KeysFocusContext.Provider value={keysFocus}>
      <KeysFocusTargetContext.Provider value={keysFocusTarget}>
        <KeysFocusHandledContext.Provider value={keysFocusHandled}>
          <KeysFocusMarkHandledContext.Provider value={markKeysFocusHandled}>
            <ComposerModelContext.Provider value={model}>
              <StudySlotContext.Provider value={studySlot}>
                <StudyTabSwitchContext.Provider value={studySwitch}>{children}</StudyTabSwitchContext.Provider>
              </StudySlotContext.Provider>
            </ComposerModelContext.Provider>
          </KeysFocusMarkHandledContext.Provider>
        </KeysFocusHandledContext.Provider>
      </KeysFocusTargetContext.Provider>
    </KeysFocusContext.Provider>
  );
}
