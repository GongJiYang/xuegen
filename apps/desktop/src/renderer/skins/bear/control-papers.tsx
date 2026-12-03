// Bear 总控 「书房」 论文栏（reading-redesign-1203 ①）：待读 / 读完，代读、自己读、改优先级、不读了。

import { useEffect, useRef, useState } from "react";
import type { ControlPanelProps } from "../contract.js";
import type { Paper, PaperList, PaperPriority } from "@shared/shelf-reading.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { findPapersPrompt, proxyPaperPrompt, selfPaperPrompt } from "../../core/shelf-reading/prompts.js";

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

export function ShelfPapers({
  papers,
  onAsk,
  onPaperPriority,
  onPaperDrop,
}: {
  papers: PaperList | null | undefined;
  onAsk: ControlPanelProps["onAsk"];
  onPaperPriority: ControlPanelProps["onPaperPriority"];
  onPaperDrop: ControlPanelProps["onPaperDrop"];
}) {
  const s = shelfReadingStrings;
  if (papers === null || papers === undefined) {
    return <p className="bear-cp-meta">{s.papersLoading}</p>;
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
        </div>
      ))}
      <p className="bear-cp-foot">
        <button type="button" className="bear-cp-link" onClick={() => onAsk(findPapersPrompt(""))}>
          {s.findPaper}
        </button>
      </p>
    </>
  );
}
