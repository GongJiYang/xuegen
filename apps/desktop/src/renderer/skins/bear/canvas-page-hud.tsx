import type { ChangeEvent, JSX } from "react";
import { CanvasMaterialEmpty, CanvasMaterialMenu } from "./canvas-material-parts.js";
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
}): JSX.Element {
  return (
    <>
      <CanvasPageTitle
        title={title}
        autoFocus={autoFocusTitle}
        onFocusHandled={onTitleFocusHandled}
        onSave={onSaveTitle}
      />
      <CanvasPageZoom
        scale={scale}
        onZoomOut={onZoomOut}
        onZoomIn={onZoomIn}
        onReset={onReset}
        onFitAll={onFitAll}
        onTidy={onTidy}
        tidyDisabled={tidyDisabled}
        leading={
          <CanvasMaterialMenu
            onFromComputer={onFromComputer}
            onFromShelf={onFromShelf}
            onPasteUrl={onPasteUrl}
          />
        }
      />
      {showEmpty && (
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
