import type { ChangeEvent, JSX } from "react";
import type { CanvasPatch } from "@shared/canvas-doc.js";
import type { CanvasPluginChoices } from "@shared/plugins.js";
import { CanvasMaterialEmpty, CanvasMaterialMenu } from "./canvas-material-parts.js";
import { CanvasPluginsMenu } from "./canvas-plugins-menu.js";
import { CanvasPageTitle, CanvasPageZoom } from "./canvas-page-parts.js";

export function CanvasPageHud({
  title,
  autoFocusTitle,
  onTitleFocusHandled,
  onSaveTitle,
  scale,
  onZoomOut,
  onZoomIn,
  onReset,
  onFitAll,
  onTidy,
  tidyDisabled,
  onFromComputer,
  onFromShelf,
  onPasteUrl,
  showEmpty,
  setFileInput,
  onFileInputChange,
  plugins,
  subject,
  apply,
  viewOnly = false,
  onToggleView,
  hideTitle = false,
}: {
  title: string;
  autoFocusTitle: boolean;
  onTitleFocusHandled: () => void;
  onSaveTitle: (title: string) => void;
  scale: number;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onReset: () => void;
  onFitAll: () => void;
  onTidy: () => void;
  tidyDisabled: boolean;
  onFromComputer: () => void;
  onFromShelf: () => void;
  onPasteUrl: () => void;
  showEmpty: boolean;
  setFileInput: (element: HTMLInputElement | null) => void;
  onFileInputChange: (event: ChangeEvent<HTMLInputElement>) => void;
  plugins?: CanvasPluginChoices | undefined;
  subject?: string | null | undefined;
  apply: (patch: CanvasPatch) => void;
  viewOnly?: boolean | undefined;
  onToggleView: () => void;
  hideTitle?: boolean | undefined;
}): JSX.Element {
  return (
    <>
      {!hideTitle && (
        <CanvasPageTitle
          title={title}
          autoFocus={autoFocusTitle}
          onFocusHandled={onTitleFocusHandled}
          onSave={onSaveTitle}
        />
      )}
      <CanvasPageZoom
        scale={scale}
        onZoomOut={onZoomOut}
        onZoomIn={onZoomIn}
        onReset={onReset}
        onFitAll={onFitAll}
        onTidy={viewOnly ? undefined : onTidy}
        tidyDisabled={tidyDisabled}
        leading={
          viewOnly ? undefined : (
            <>
              <CanvasMaterialMenu
                onFromComputer={onFromComputer}
                onFromShelf={onFromShelf}
                onPasteUrl={onPasteUrl}
              />
              <CanvasPluginsMenu choices={plugins} subject={subject} apply={apply} />
            </>
          )
        }
        viewOnly={viewOnly}
        onToggleView={onToggleView}
      />
      {showEmpty && !viewOnly && (
        <CanvasMaterialEmpty
          onFromComputer={onFromComputer}
          onFromShelf={onFromShelf}
          onPasteUrl={onPasteUrl}
        />
      )}
      <input
        ref={setFileInput}
        type="file"
        multiple
        accept=".pdf,.epub,.md,.markdown,.txt"
        hidden
        onChange={onFileInputChange}
      />
    </>
  );
}
