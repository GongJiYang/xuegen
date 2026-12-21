// Bear 总控 「书房」 论文栏（reading-redesign-1203 ①）：待读 / 读完，代读、自己读、改优先级、不读了。

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ControlPanelProps } from "../contract.js";
import type { Paper, PaperList, PaperPriority, ShelfCards } from "@shared/shelf-reading.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import {
  addPaperPrompt,
  findPapersPrompt,
  proxyPaperPrompt,
  selfPaperPrompt,
} from "../../core/shelf-reading/prompts.js";

const PRIORITIES: readonly PaperPriority[] = ["high", "medium", "low"];

function PriorityPicker({
  paper,
  onPick,
  onClose,
}: {
  paper: Paper;
  onPick: ControlPanelProps["onPaperPriority"];
  onClose(): void;
}) {
  return (
    <span
      className="bear-pb-seg"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      {PRIORITIES.map((key) => (
        <button
          key={key}
          type="button"
          className={paper.priority === key ? "is-on" : ""}
          aria-pressed={paper.priority === key}
          onClick={() => onPick?.(paper.slug, key)}
        >
          {shelfReadingStrings.priority[key]}
        </button>
      ))}
    </span>
  );
}

function InboxPaper({
  paper,
  onAsk,
  onPaperPriority,
  onPaperDrop,
}: {
  paper: Paper;
  onAsk: ControlPanelProps["onAsk"];
  onPaperPriority: ControlPanelProps["onPaperPriority"];
  onPaperDrop: ControlPanelProps["onPaperDrop"];
}) {
  const s = shelfReadingStrings;
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );
  const requestDrop = (): void => {
    if (confirming) {
      onPaperDrop?.(paper.slug);
      setConfirming(false);
      return;
    }
    setConfirming(true);
    timer.current = window.setTimeout(() => setConfirming(false), 3000);
  };
  return (
    <div className="bear-cp-row">
      <p className="bear-cp-name">
        {paper.title}
        <span className="bear-cp-tag">{s.priority[paper.priority]}</span>
      </p>
      <p className="bear-cp-meta">{s.paperMeta(paper.url, paper.pages, paper.added)}</p>
      <div className="bear-cp-acts">
        <button type="button" className="bear-cp-link" onClick={() => onAsk(proxyPaperPrompt(paper))}>
          {s.actProxy}
        </button>
        <button type="button" className="bear-cp-link" onClick={() => onAsk(selfPaperPrompt(paper))}>
          {s.actSelf}
        </button>
        {picking ? (
          <PriorityPicker
            paper={paper}
            onPick={(slug, priority) => {
              setPicking(false);
              onPaperPriority?.(slug, priority);
            }}
            onClose={() => setPicking(false)}
          />
        ) : (
          <button type="button" className="bear-cp-link" onClick={() => setPicking(true)}>
            {s.actPriority}
          </button>
        )}
        <button type="button" className="bear-cp-link" onClick={requestDrop}>
          {confirming ? s.actDropConfirm : s.actDrop}
        </button>
      </div>
    </div>
  );
}

/** 加论文（只有链接 / 路径、优先级、做卡）：只收进待读，不读。 */
export function AddPaper({ onAsk }: { onAsk: ControlPanelProps["onAsk"] }) {
  const s = shelfReadingStrings;
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [priority, setPriority] = useState<PaperPriority>("medium");
  const [cards, setCards] = useState<ShelfCards>("off");
  const [error, setError] = useState<string | null>(null);
  const close = (): void => {
    setOpen(false);
    setError(null);
  };
  if (!open) {
    return (
      <button type="button" className="bear-cp-link" onClick={() => setOpen(true)}>
        {s.addPaper}
      </button>
    );
  }
  const submit = (): void => {
    const trimmed = link.trim();
    if (trimmed === "") return setError(s.formPaperMissing);
    onAsk(addPaperPrompt({ link: trimmed, priority, cards }));
    setOpen(false);
    setLink("");
    setError(null);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter") submit();
    if (event.key === "Escape") close();
  };
  return (
    <div className="bear-cp-addbook" role="dialog" aria-label={s.formPaperTitle}>
      <p className="bear-cp-addbook-h">{s.formPaperTitle}</p>
      <div className="bear-cp-addbook-grid">
        <label htmlFor="bear-addpaper-link">{s.formPaperLink}</label>
        <input
          id="bear-addpaper-link"
          className="bear-cp-input"
          placeholder={s.formPaperPlaceholder}
          value={link}
          autoFocus
          onChange={(event) => setLink(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <span>{s.formPaperPriority}</span>
        <span className="bear-pb-seg">
          {PRIORITIES.map((value) => (
            <button
              key={value}
              type="button"
              className={priority === value ? "is-on" : ""}
              aria-pressed={priority === value}
              onClick={() => setPriority(value)}
            >
              {s.priority[value]}
            </button>
          ))}
        </span>
        <span>{s.formCards}</span>
        <span className="bear-pb-seg">
          {(["off", "on"] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={cards === value ? "is-on" : ""}
              aria-pressed={cards === value}
              onClick={() => setCards(value)}
            >
              {s.cardsWords[value]}
            </button>
          ))}
        </span>
      </div>
      <p className="bear-cp-meta">{s.formPaperNote}</p>
      {error !== null && (
        <p role="alert" className="bear-cp-meta is-warn">
          {error}
        </p>
      )}
      <p className="bear-cp-addbook-acts">
        <button type="button" className="bear-btn bear-btn-primary" onClick={submit}>
          {s.formPaperSend}
        </button>
        <button type="button" className="bear-cp-link" onClick={close}>
          {s.cancel}
        </button>
      </p>
    </div>
  );
}

/** 论文栏底部的两个按钮：加论文 / 找论文（加载中也显示）。 */
function PapersFoot({ onAsk }: { onAsk: ControlPanelProps["onAsk"] }) {
  const s = shelfReadingStrings;
  return (
    <div className="bear-cp-foot">
      <AddPaper onAsk={onAsk} />
      <button type="button" className="bear-cp-link" onClick={() => onAsk(findPapersPrompt(""))}>
        {s.findPaper}
      </button>
    </div>
  );
}

export function ShelfPapers({
  papers,
  onAsk,
  onPaperPriority,
  onPaperDrop,
  onViewPaper,
}: {
  papers: PaperList | null | undefined;
  onAsk: ControlPanelProps["onAsk"];
  onPaperPriority: ControlPanelProps["onPaperPriority"];
  onPaperDrop: ControlPanelProps["onPaperDrop"];
  onViewPaper?: ControlPanelProps["onViewPaper"];
}) {
  const s = shelfReadingStrings;
  if (papers === null || papers === undefined) {
    return (
      <>
        <p className="bear-cp-meta">{s.papersLoading}</p>
        <PapersFoot onAsk={onAsk} />
      </>
    );
  }
  return (
    <>
      <p className="bear-cp-sub">{s.inbox}</p>
      {papers.inbox.length === 0 && <p className="bear-cp-meta">{s.inboxEmpty}</p>}
      {papers.inbox.map((paper) => (
        <InboxPaper
          key={paper.slug}
          paper={paper}
          onAsk={onAsk}
          onPaperPriority={onPaperPriority}
          onPaperDrop={onPaperDrop}
        />
      ))}
      <p className="bear-cp-sub">{s.done}</p>
      {papers.done.length === 0 && <p className="bear-cp-meta">{s.doneEmpty}</p>}
      {papers.done.map((paper) => (
        <div key={paper.slug} className="bear-cp-row">
          <p className="bear-cp-name">
            {paper.title}
            <span className={`bear-cp-tag${paper.mode === "proxy" ? " is-proxy" : ""}`}>
              {paper.mode === "proxy" ? s.modes.proxy : s.modes.self}
            </span>
          </p>
          <p className="bear-cp-meta">{s.paperDoneMeta(paper.read, paper.cards === "on")}</p>
          <div className="bear-cp-acts">
            <button
              type="button"
              className="bear-cp-link"
              onClick={() => onViewPaper?.(paper.slug, paper.title)}
            >
              {s.digestView}
            </button>
          </div>
        </div>
      ))}
      <PapersFoot onAsk={onAsk} />
    </>
  );
}
