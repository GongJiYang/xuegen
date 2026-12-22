/**
 * 科目页「讲义」页签（#414 4/4，设计稿 lecture-1208）：
 * 左边按课次列每节课的原文，可勾选多份点「整理成讲义」；右边读讲义，
 * 随时切到它整理自的原文。数据只读，讲义由课程会话里的 `lecture-notes` 写。
 */

import { useState, type ReactElement, type ReactNode } from "react";
import { lectureNotesPrompt } from "../../core/lectures/prompts.js";
import { lectureStrings } from "../../core/lectures/strings.js";
import { useLectureText } from "../../core/lectures/use-lecture-text.js";
import { useSubjectLectures } from "../../core/lectures/use-subject-lectures.js";
import {
  lectureCourseSlug,
  lectureRows,
  lectureState,
  type LectureNoteRef,
  type LectureRow,
} from "../../core/lectures/view.js";
import { subjectStrings } from "../../core/subject/strings.js";

interface OpenNote {
  kind: "note";
  row: LectureRow;
  note: LectureNoteRef;
}

interface OpenRaw {
  kind: "raw";
  path: string;
  title: string;
}

type Open = OpenNote | OpenRaw;

function shortDate(date: string): string {
  return date.slice(5);
}

function rawPathFor(note: LectureNoteRef): string | null {
  const source = note.sources[0];
  if (source === undefined) return null;
  return note.path.replace(/[^/]+$/, `raw/${source}`);
}

function noteDates(row: LectureRow): string {
  return row.date === "" ? "未知日期" : shortDate(row.date);
}

function toggleSameCourse(selected: readonly string[], path: string): string[] {
  if (selected.includes(path)) return selected.filter((item) => item !== path);
  const slug = lectureCourseSlug(path);
  const same = selected.filter((item) => lectureCourseSlug(item) === slug);
  return [...same, path];
}

function Loading(): ReactElement {
  return <p className="bear-muted">{subjectStrings.loading}</p>;
}

/** The reader's heading: a note's title, or the lesson when showing its raw text. */
function openTitle(open: Open, mode: "note" | "raw"): string {
  if (open.kind === "raw") return open.title;
  return mode === "raw" ? open.row.lessons : open.note.title;
}

function LessonRow(props: {
  row: LectureRow;
  selected: readonly string[];
  open: Open | null;
  onToggle(path: string): void;
  onOpenRaw(path: string, title: string): void;
}): ReactElement {
  const state = lectureState(props.row);
  return (
    <div className="bear-lx-lesson">
      <div className="bear-lx-lt">
        <b>{props.row.lessons}</b>
        <span className="bear-lx-tp" title={props.row.topic ?? undefined}>{props.row.topic}</span>
        {props.row.date !== "" && <span className="bear-lx-d">{shortDate(props.row.date)}</span>}
        <span className="bear-lx-st" data-st={state}>
          {state === "done" ? lectureStrings.stateDone : lectureStrings.stateRaw}
        </span>
      </div>
      {props.row.raws.map((raw) => (
        <label className="bear-lx-sess" key={raw.path}>
          <input
            type="checkbox"
            checked={props.selected.includes(raw.path)}
            onChange={() => props.onToggle(raw.path)}
          />
          <span>{raw.label}</span>
          <button
            type="button"
            className="bear-link bear-lx-open"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              props.onOpenRaw(raw.path, raw.label);
            }}
          >
            {lectureStrings.openRaw}
          </button>
        </label>
      ))}
    </div>
  );
}

export function LecturesTab(props: {
  subjectId: string;
  courseTitles: Record<string, string>;
  onLectureNotes(slug: string, text: string): void;
  renderMarkdown(md: string): ReactNode;
}): ReactElement {
  const resource = useSubjectLectures(props.subjectId);
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<Open | null>(null);
  const [mode, setMode] = useState<"note" | "raw">("note");
  const rows = resource.state.status === "ready" && resource.state.value !== null ? lectureRows(resource.state.value) : [];
  const notes = rows.flatMap((row) => row.notes);
  const hasRaw = rows.some((row) => row.raws.length > 0);

  const openNote = (row: LectureRow, note: LectureNoteRef): void => {
    setOpen({ kind: "note", row, note });
    setMode("note");
  };

  const openRaw = (path: string, title: string): void => {
    setOpen({ kind: "raw", path, title });
    setMode("raw");
  };

  const readPath =
    open === null
      ? null
      : open.kind === "raw"
        ? open.path
        : mode === "raw"
          ? rawPathFor(open.note)
          : open.note.path;
  const text = useLectureText(readPath);

  const go = (): void => {
    if (selected.length === 0) return;
    const slug = lectureCourseSlug(selected[0]!);
    if (slug === null) return;
    props.onLectureNotes(
      slug,
      lectureNotesPrompt({
        slug,
        courseTitle: props.courseTitles[slug] ?? slug,
        paths: selected,
        title: null,
      }),
    );
    setSelected([]);
  };

  const title = open === null ? "" : openTitle(open, mode);

  return (
    <div className="bear-lx">
      <div className="bear-lx-list">
        <div className="bear-lx-bar bear-card bear-card--sm bear-card--fill">
          <span className="bear-lx-n">
            {selected.length > 0 ? lectureStrings.picked(selected.length) : lectureStrings.pickHint}
          </span>
          <button type="button" className="bear-lx-go bear-btn bear-btn-primary" disabled={selected.length === 0} onClick={go}>
            {lectureStrings.go}
          </button>
        </div>
        {resource.state.status === "loading" && <Loading />}
        {resource.state.status === "error" && <p className="bear-muted">{subjectStrings.failed}</p>}
        {resource.state.status === "ready" &&
          rows.map((row) => (
            <LessonRow
              key={row.key}
              row={row}
              selected={selected}
              open={open}
              onToggle={(path) => setSelected((current) => toggleSameCourse(current, path))}
              onOpenRaw={openRaw}
            />
          ))}
        {notes.length > 0 && (
          <div className="bear-lx-grp">{lectureStrings.notesHead}</div>
        )}
        {notes.map((note) => (
          <button
            key={note.path}
            type="button"
            className="bear-lx-note"
            aria-current={open?.kind === "note" && open.note.path === note.path ? "true" : undefined}
            onClick={() => {
              const row = rows.find((candidate) => candidate.notes.includes(note));
              if (row !== undefined) openNote(row, note);
            }}
          >
            {note.title}
            <span className="bear-lx-src">{`${note.sources.length} 份原文`}</span>
          </button>
        ))}
      </div>
      <div className="bear-lx-reader">
        {open === null ? (
          <p className="bear-lx-empty">{hasRaw ? lectureStrings.empty : lectureStrings.none}</p>
        ) : (
          <>
            <div className="bear-lx-rh">
              <b>{title}</b>
              {open.kind === "note" && open.note.sources.length > 0 && (
                <span className="bear-lx-sw">
                  <button type="button" data-on={mode === "note" ? "" : undefined} onClick={() => setMode("note")}>
                    {lectureStrings.viewNote}
                  </button>
                  <button type="button" data-on={mode === "raw" ? "" : undefined} onClick={() => setMode("raw")}>
                    {lectureStrings.viewRaw}
                  </button>
                </span>
              )}
            </div>
            {open.kind === "note" && mode === "note" && (
              <p className="bear-lx-meta">{lectureStrings.meta(noteDates(open.row))}</p>
            )}
            {text.status === "loading" && <Loading />}
            {text.status === "error" && <p className="bear-muted">{subjectStrings.failed}</p>}
            {text.status === "ready" && props.renderMarkdown(text.text)}
          </>
        )}
      </div>
    </div>
  );
}
