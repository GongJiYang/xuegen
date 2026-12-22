import { useContext, useState, type ReactElement } from "react";
import type { ReadingItem, ReadingNode } from "../../core/content/reading.js";
import { readingStrings as s } from "../../core/content/reading-strings.js";
import { ShellNavContext } from "./tiles-context.js";

function open(url: string): void {
  window.open(url, "_blank", "noreferrer");
}

export function ReadingCard({ node }: { node: ReadingNode }): ReactElement {
  const nav = useContext(ShellNavContext);
  const askControl = nav?.askControl ?? null;
  const [added, setAdded] = useState<ReadonlySet<string>>(() => new Set());

  if ("error" in node) {
    return (
      <section className="bear-reading bear-card">
        <header>
          <b>{s.broken}</b>
        </header>
        <pre className="bear-code">
          <code>{node.error}</code>
        </pre>
      </section>
    );
  }

  const add = (item: ReadingItem): void => {
    if (askControl === null) return;
    askControl(s.addPrompt(item.title, item.url, node.topic));
    setAdded((previous) => new Set(previous).add(item.url));
  };

  return (
    <section className="bear-reading bear-card">
      <header>
        <b>{s.title(node.topic)}</b>
        <span className="bear-ri-grow" />
        <small>{node.searched}</small>
      </header>
      {node.items.map((item) => (
        <article className="bear-reading-item" key={item.url}>
          <a href={item.url} target="_blank" rel="noreferrer">
            {item.title}
          </a>
          <p className="bear-reading-meta">{`${item.site} · ${item.length}`}</p>
          <p className="bear-reading-why">{item.why}</p>
          <div className="bear-reading-acts">
            {askControl !== null && (
              <button
                type="button"
                className="bear-btn bear-btn-secondary"
                disabled={added.has(item.url)}
                onClick={() => add(item)}
              >
                {added.has(item.url) ? s.added : s.add}
              </button>
            )}
            <button type="button" className="bear-btn bear-btn-ghost" onClick={() => open(item.url)}>
              {s.open}
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}
