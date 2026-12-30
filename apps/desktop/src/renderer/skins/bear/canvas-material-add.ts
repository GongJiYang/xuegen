import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent as ReactDragEvent,
  type RefObject,
} from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { MATERIAL_HEIGHT_MAX, MATERIAL_WIDTH, type MaterialSource } from "@shared/material.js";
import * as client from "../../core/client.js";
import { recordAddedNode } from "../../core/canvas/undo-store.js";
import { placeMaterialPoints, type PlacementRect } from "../../core/canvas/material-placement.js";
import { placeholderTitleOf } from "../../core/canvas/material-view.js";
import { reveal, toWorld, type CanvasInsets, type CanvasView } from "../../core/lesson-canvas/viewport.js";
import type { MaterialPick } from "./material-dialogs.js";
import { viewportSize } from "./canvas-view-parts.js";

export interface MaterialPlaceholder {
  key: string;
  title: string;
  x: number;
  y: number;
  status: "loading" | "error";
  error?: string;
}

export type MaterialPlaceOutcome =
  | { ok: true; nodeId: string }
  | { ok: false; error: string };

export type MaterialDialogKind = "none" | "shelf" | "url";

export interface MaterialAddController {
  placeholders: MaterialPlaceholder[];
  dismissPlaceholder: (key: string) => void;
  dialog: MaterialDialogKind;
  openDialog: (kind: Exclude<MaterialDialogKind, "none">) => void;
  closeDialog: () => void;
  setFileInput: (element: HTMLInputElement | null) => void;
  openFilePicker: () => void;
  onFileInputChange: (event: ChangeEvent<HTMLInputElement>) => void;
  dragActive: boolean;
  onDragOver: (event: ReactDragEvent<HTMLDivElement>) => void;
  onDragLeave: (event: ReactDragEvent<HTMLDivElement>) => void;
  onDrop: (event: ReactDragEvent<HTMLDivElement>) => void;
  placePicks: (picks: MaterialPick[]) => void;
  placeUrl: (source: { url: string }) => Promise<MaterialPlaceOutcome>;
  placeSourceAt: (
    source: MaterialSource,
    title: string,
    start: CanvasPoint,
  ) => Promise<MaterialPlaceOutcome>;
}

function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function hasFiles(event: { dataTransfer: DataTransfer | null }): boolean {
  const transfer = event.dataTransfer;
  if (transfer === null || transfer === undefined) return false;
  const types = transfer.types === undefined ? [] : Array.from(transfer.types);
  if (types.includes("Files")) return true;
  return transfer.files !== undefined && transfer.files.length > 0;
}

export function useCanvasMaterialAdd({
  canvasId,
  viewportRef,
  getView,
  setView,
  reload,
  obstacles,
  visibleInsets,
  viewOnly = false,
}: {
  canvasId: string;
  viewportRef: RefObject<HTMLDivElement | null>;
  getView: () => CanvasView;
  setView: (view: CanvasView) => void;
  reload: () => Promise<CanvasDoc | null>;
  obstacles: readonly PlacementRect[];
  visibleInsets: CanvasInsets;
  viewOnly?: boolean | undefined;
}): MaterialAddController {
  const [placeholders, setPlaceholders] = useState<MaterialPlaceholder[]>([]);
  const [dialog, setDialog] = useState<MaterialDialogKind>("none");
  const [dragActive, setDragActive] = useState(false);
  const [fileInput, setFileInput] = useState<HTMLInputElement | null>(null);
  const counterRef = useRef(0);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, [canvasId]);

  const centerPoint = useCallback((): CanvasPoint => {
    const element = viewportRef.current;
    const width = element?.clientWidth ?? 0;
    const height = element?.clientHeight ?? 0;
    return toWorld(getView(), { x: width / 2 - 160, y: height / 2 - 100 });
  }, [getView, viewportRef]);

  const revealPoint = useCallback(
    (point: CanvasPoint): void => {
      const viewport = viewportSize(viewportRef.current);
      if (viewport.w <= 0 || viewport.h <= 0) return;
      const rect = { x: point.x, y: point.y, w: MATERIAL_WIDTH, h: MATERIAL_HEIGHT_MAX };
      const current = getView();
      const next = reveal(current, rect, viewport, visibleInsets);
      if (next !== current) setView(next);
    },
    [getView, setView, viewportRef, visibleInsets],
  );

  const updatePlaceholder = useCallback((key: string, patch: Partial<MaterialPlaceholder>): void => {
    if (!aliveRef.current) return;
    setPlaceholders((current) => current.map((entry) => (entry.key === key ? { ...entry, ...patch } : entry)));
  }, []);

  const placeOne = useCallback(
    (
      source: MaterialSource,
      title: string,
      point: CanvasPoint,
      keepErrorPlaceholder = true,
      revealOnSuccess = true,
    ): Promise<MaterialPlaceOutcome> => {
      const key = `ph-${counterRef.current++}`;
      const placeholder: MaterialPlaceholder = {
        key,
        title,
        x: point.x,
        y: point.y,
        status: "loading",
      };
      setPlaceholders((current) => [...current, placeholder]);
      return client
        .data({ kind: "canvas.addMaterial", id: canvasId, source, x: point.x, y: point.y })
        .then((result) => {
          if (!result.ok) {
            if (keepErrorPlaceholder) updatePlaceholder(key, { status: "error", error: result.error });
            else if (aliveRef.current) setPlaceholders((current) => current.filter((entry) => entry.key !== key));
            return { ok: false as const, error: result.error };
          }
          const nodeId = result.data.nodeId;
          const record = (): { ok: true; nodeId: string } => {
            if (result.data.reused !== true) recordAddedNode(canvasId, nodeId);
            return { ok: true as const, nodeId };
          };
          if (!aliveRef.current) return record();
          setPlaceholders((current) => current.filter((entry) => entry.key !== key));
          if (revealOnSuccess) revealPoint(point);
          return reload().then(record);
        })
        .catch((reason: unknown) => {
          const error = reasonOf(reason);
          if (keepErrorPlaceholder) updatePlaceholder(key, { status: "error", error });
          else if (aliveRef.current) setPlaceholders((current) => current.filter((entry) => entry.key !== key));
          return { ok: false as const, error };
        });
    },
    [canvasId, reload, revealPoint, updatePlaceholder],
  );

  const placeItems = useCallback(
    (items: readonly { source: MaterialSource; title: string }[], start: CanvasPoint): void => {
      const points = placeMaterialPoints(start, items.length, obstacles);
      items.forEach((item, index) => {
        const point = points[index] ?? start;
        void placeOne(item.source, item.title, point);
      });
    },
    [obstacles, placeOne],
  );

  const placeFiles = useCallback(
    (files: readonly File[], start: CanvasPoint): void => {
      const items: { source: MaterialSource; title: string }[] = [];
      for (const file of files) {
        const path = client.pathForFile(file);
        if (path === null) continue;
        const source: MaterialSource = { path };
        items.push({ source, title: file.name === "" ? placeholderTitleOf(source) : file.name });
      }
      if (items.length > 0) placeItems(items, start);
    },
    [placeItems],
  );

  const openFilePicker = useCallback((): void => {
    fileInput?.click();
  }, [fileInput]);

  const onFileInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>): void => {
      if (viewOnly) return;
      const files = Array.from(event.currentTarget.files ?? []);
      event.currentTarget.value = "";
      placeFiles(files, centerPoint());
    },
    [centerPoint, placeFiles, viewOnly],
  );

  const dismissPlaceholder = useCallback((key: string): void => {
    setPlaceholders((current) => current.filter((entry) => entry.key !== key));
  }, []);

  const openDialog = useCallback((kind: Exclude<MaterialDialogKind, "none">): void => {
    setDialog(kind);
  }, []);

  const closeDialog = useCallback((): void => {
    setDialog("none");
  }, []);

  const placePicks = useCallback(
    (picks: MaterialPick[]): void => {
      placeItems(
        picks.map((pick) => ({ source: pick.source, title: pick.title })),
        centerPoint(),
      );
    },
    [centerPoint, placeItems],
  );

  const placeUrl = useCallback(
    (source: { url: string }): Promise<MaterialPlaceOutcome> => {
      const point = placeMaterialPoints(centerPoint(), 1, obstacles)[0] ?? centerPoint();
      return placeOne(source, placeholderTitleOf(source), point, false);
    },
    [centerPoint, obstacles, placeOne],
  );

  const placeSourceAt = useCallback(
    (source: MaterialSource, title: string, start: CanvasPoint): Promise<MaterialPlaceOutcome> => {
      const point = placeMaterialPoints(start, 1, obstacles)[0] ?? start;
      return placeOne(source, title, point, false, false);
    },
    [obstacles, placeOne],
  );

  const onDragOver = useCallback(
    (event: ReactDragEvent<HTMLDivElement>): void => {
      if (viewOnly || !hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setDragActive(true);
    },
    [viewOnly],
  );

  const onDragLeave = useCallback((event: ReactDragEvent<HTMLDivElement>): void => {
    if (!hasFiles(event)) return;
    const related = event.relatedTarget;
    if (related instanceof Node && event.currentTarget.contains(related)) return;
    setDragActive(false);
  }, []);

  const onDrop = useCallback(
    (event: ReactDragEvent<HTMLDivElement>): void => {
      if (viewOnly || !hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      setDragActive(false);
      const element = viewportRef.current ?? event.currentTarget;
      const rect = element.getBoundingClientRect();
      const point = toWorld(getView(), {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
      placeFiles(Array.from(event.dataTransfer.files), point);
    },
    [getView, placeFiles, viewportRef, viewOnly],
  );

  useEffect(() => {
    const onWindowDragOver = (event: DragEvent): void => {
      if (hasFiles(event)) event.preventDefault();
    };
    const onWindowDrop = (event: DragEvent): void => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragActive(false);
    };
    window.addEventListener("dragover", onWindowDragOver);
    window.addEventListener("drop", onWindowDrop);
    return () => {
      window.removeEventListener("dragover", onWindowDragOver);
      window.removeEventListener("drop", onWindowDrop);
    };
  }, []);

  return {
    placeholders,
    dismissPlaceholder,
    dialog,
    openDialog,
    closeDialog,
    setFileInput,
    openFilePicker,
    onFileInputChange,
    dragActive,
    onDragOver,
    onDragLeave,
    onDrop,
    placePicks,
    placeUrl,
    placeSourceAt,
  };
}
