import { useEffect, useRef, useState, type RefObject } from "react";
import type { Folder, FolderRow, FolderToday } from "../../core/nav/folders.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";

function rowShape(row: FolderRow): string {
  return JSON.stringify([
    row.file,
    row.title,
    row.time,
    row.current,
    row.lesson,
    row.date,
    row.topic,
    row.book ?? false,
    row.waiting ?? false,
    row.busy,
  ]);
}

function todayShape(today: FolderToday): string {
  return JSON.stringify([
    today.label,
    today.full,
    today.topic,
    today.busy,
    today.active,
    today.started,
    today.when,
    today.date ?? null,
  ]);
}

export function foldersShape(folders: readonly Folder[]): string {
  return JSON.stringify(
    folders.map((folder) => [
      folder.key,
      folder.name,
      folder.custom,
      folder.dot,
      folder.waiting,
      folder.rows.map(rowShape),
      folder.todayRows !== undefined
        ? folder.todayRows.map(todayShape)
        : folder.today === null
          ? []
          : [todayShape(folder.today)],
    ]),
  );
}

export function entriesShape(entries: readonly SidebarEntry[]): string {
  return JSON.stringify(
    entries.map((entry) => [
      entry.key,
      entry.type,
      entry.name,
      entry.canvasId,
      entry.subjectId,
      entry.broken,
      entry.usedAt,
      entry.today,
      entry.waiting,
      entry.busy,
      entry.open,
      entry.chats.map(rowShape),
    ]),
  );
}

export function useSidebarMore(
  collapsed: boolean,
  query: string,
  entries: readonly SidebarEntry[],
  folders: readonly Folder[],
): { mainRef: RefObject<HTMLDivElement | null>; more: boolean } {
  const mainRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const shape = `${entriesShape(entries)}|${foldersShape(folders)}`;
  useEffect(() => {
    const main = mainRef.current;
    if (main === null) return;
    let frame: number | null = null;
    const update = (): void => {
      frame = null;
      setMore(main.scrollHeight - main.scrollTop - main.clientHeight > 1);
    };
    const schedule = (): void => {
      if (frame !== null) return;
      if (typeof requestAnimationFrame === "function") {
        frame = requestAnimationFrame(update);
      } else {
        frame = setTimeout(update, 0) as unknown as number;
      }
    };
    schedule();
    main.addEventListener("scroll", schedule);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(main);
    return () => {
      if (frame !== null) {
        if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
        else clearTimeout(frame);
      }
      main.removeEventListener("scroll", schedule);
      observer?.disconnect();
    };
  }, [collapsed, query, shape]);
  return { mainRef, more };
}
