/** 每日必做页（routine-1205 ②）：条目增删改、星期开关、拖动排序和最近 7 天。 */

import { Fragment, useState, type ReactElement } from "react";
import type { RoutineOp, RoutineState } from "@shared/routine.js";
import { strings } from "../../core/strings.js";
import { routineStrings } from "../../core/board/routine-strings.js";

type RoutineEdit = (
  op: RoutineOp,
  name: string,
  extra?: { to?: string; days?: number[]; index?: number },
) => void;

type CellState = "done" | "miss" | "off";

function weekdayIndex(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 6 : day - 1;
}

function cellState(routine: RoutineState, item: string, day: RoutineState["week"][number]): CellState {
  if (!day.due.includes(item)) return "off";
  return day.done.includes(item) ? "done" : "miss";
}

function AddForm(props: {
  items: RoutineState["items"];
  onEdit: RoutineEdit | undefined;
}): ReactElement {
  const [name, setName] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  return (
    <>
      <form
        className="bear-rt-add"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = name.trim();
          if (trimmed === "") return;
          if (props.items.some((item) => item.name === trimmed)) {
            setDuplicate(true);
            return;
          }
          props.onEdit?.("add", trimmed, { days: [1, 2, 3, 4, 5, 6, 7] });
          setName("");
          setDuplicate(false);
        }}
      >
        <input
          aria-label={routineStrings.addPlaceholder}
          placeholder={routineStrings.addPlaceholder}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setDuplicate(false);
          }}
        />
        <button type="submit" className="bear-cp-link">
          {routineStrings.add}
        </button>
      </form>
      {duplicate && <p className="bear-rt-dup">{routineStrings.duplicate}</p>}
    </>
  );
}

function WeekTable(props: { routine: RoutineState }): ReactElement {
  const { routine } = props;
  return (
    <div className="bear-rt-week">
      <span />
      {routine.week.map((day) => (
        <span key={day.date} className="bear-rt-dayname">
          {routineStrings.dayNames[weekdayIndex(day.date)]}
        </span>
      ))}
      {routine.items.map((item) => (
        <Fragment key={item.name}>
          <span className="bear-rt-week-name">{item.name}</span>
          {routine.week.map((day) => {
            const state = cellState(routine, item.name, day);
            return (
              <i
                key={day.date}
                className={`bear-rt-cell is-${state}`}
                title={routineStrings.cellTitle(day.date, state)}
              />
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}

function ItemRow(props: {
  item: RoutineState["items"][number];
  index: number;
  editing: string | null;
  draft: string;
  onDraft(value: string): void;
  onStartRename(): void;
  onCommitRename(): void;
  onCancelRename(): void;
  onEdit: RoutineEdit | undefined;
  dragName: string | null;
  dragOver: number | null;
  onDragStart(): void;
  onDragOver(): void;
  onDrop(): void;
  onDragEnd(): void;
  count: number;
}): ReactElement {
  const { item, index, editing, draft, onEdit } = props;
  const days = item.days;
  return (
    <li
      className={`bear-rt-item${props.dragOver === index && props.dragName !== item.name ? " is-dragover" : ""}`}
      draggable
      tabIndex={0}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", item.name);
        props.onDragStart();
      }}
      onDragOver={(event) => {
        event.preventDefault();
        props.onDragOver();
      }}
      onDrop={(event) => {
        event.preventDefault();
        props.onDrop();
      }}
      onDragEnd={props.onDragEnd}
      onKeyDown={(event) => {
        if (!event.altKey) return;
        if (event.key === "ArrowUp" && index > 0) {
          event.preventDefault();
          onEdit?.("move", item.name, { index: index - 1 });
        } else if (event.key === "ArrowDown" && index < props.count - 1) {
          event.preventDefault();
          onEdit?.("move", item.name, { index: index + 1 });
        }
      }}
    >
      <span className="bear-rt-drag" aria-hidden="true">
        ⋮⋮
      </span>
      {editing === item.name ? (
        <input
          className="bear-rt-rename"
          aria-label={item.name}
          autoFocus
          value={draft}
          onChange={(event) => props.onDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") props.onCommitRename();
            if (event.key === "Escape") props.onCancelRename();
          }}
        />
      ) : (
        <button type="button" className="bear-rt-name" onClick={props.onStartRename}>
          {item.name}
        </button>
      )}
      <span className="bear-rt-days">
        {routineStrings.dayNames.map((label, indexOfDay) => {
          const day = indexOfDay + 1;
          const on = days.includes(day);
          const last = on && days.length === 1;
          return (
            <button
              key={day}
              type="button"
              className="bear-rt-day"
              aria-pressed={on}
              disabled={last}
              onClick={() => {
                if (last) return;
                const next = on ? days.filter((value) => value !== day) : [...days, day].sort((a, b) => a - b);
                onEdit?.("days", item.name, { days: next });
              }}
            >
              {label}
            </button>
          );
        })}
      </span>
      <button
        type="button"
        className="bear-cp-link bear-rt-del"
        onClick={() => {
          if (window.confirm(routineStrings.confirmRemove(item.name))) onEdit?.("remove", item.name);
        }}
      >
        {routineStrings.remove}
      </button>
    </li>
  );
}

export function RoutinePage(props: {
  routine: RoutineState | null;
  onEdit?: RoutineEdit | undefined;
}): ReactElement {
  const { routine, onEdit } = props;
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [dragName, setDragName] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  if (routine === null) {
    return (
      <section className="bear-rt" aria-label={routineStrings.pageTitle}>
        <p className="bear-cp-meta">{strings.panel.blockLoading}</p>
      </section>
    );
  }
  const commitRename = (): void => {
    if (editing === null) return;
    const next = draft.trim();
    if (next !== "" && next !== editing) onEdit?.("rename", editing, { to: next });
    setEditing(null);
  };
  return (
    <section className="bear-rt" aria-label={routineStrings.pageTitle}>
      <h2 className="bear-rt-h">{routineStrings.pageTitle}</h2>
      {routine.items.length === 0 ? (
        <>
          <AddForm items={routine.items} onEdit={onEdit} />
          <p className="bear-rt-sub">{routineStrings.empty}</p>
        </>
      ) : (
        <>
          <p className="bear-rt-sub">{routineStrings.pageSub}</p>
          <ul className="bear-rt-list">
            {routine.items.map((item, index) => (
              <ItemRow
                key={item.name}
                item={item}
                index={index}
                count={routine.items.length}
                editing={editing}
                draft={draft}
                onDraft={setDraft}
                onStartRename={() => {
                  setEditing(item.name);
                  setDraft(item.name);
                }}
                onCommitRename={commitRename}
                onCancelRename={() => setEditing(null)}
                onEdit={onEdit}
                dragName={dragName}
                dragOver={dragOver}
                onDragStart={() => setDragName(item.name)}
                onDragOver={() => setDragOver(index)}
                onDrop={() => {
                  if (dragName !== null && dragName !== item.name) {
                    onEdit?.("move", dragName, { index });
                  }
                  setDragName(null);
                  setDragOver(null);
                }}
                onDragEnd={() => {
                  setDragName(null);
                  setDragOver(null);
                }}
              />
            ))}
          </ul>
          <AddForm items={routine.items} onEdit={onEdit} />
          <h3 className="bear-rt-h3">{routineStrings.weekTitle}</h3>
          <p className="bear-rt-sub">{routineStrings.weekSub}</p>
          <WeekTable routine={routine} />
        </>
      )}
    </section>
  );
}
