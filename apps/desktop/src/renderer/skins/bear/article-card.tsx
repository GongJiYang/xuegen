import { useContext, useState, type ReactElement } from "react";
import type { ArticleSavedNode } from "../../core/content/article-saved.js";
import { articleStrings } from "../../core/content/article-strings.js";
import { ContentActionsContext } from "../../core/content/actions.js";
import * as client from "../../core/client.js";

export function ArticleCard({ node }: { node: ArticleSavedNode }): ReactElement {
  const actions = useContext(ContentActionsContext);
  const [done, setDone] = useState<"trashed" | "kept" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = actions !== null && actions.readOnly !== true ? actions.send : null;
  const article = actions?.article ?? null;

  if ("error" in node) {
    return (
      <section className="bear-art bear-card">
        <header>
          <b>{articleStrings.title}</b>
        </header>
        <p className="bear-art-ask" role="alert">
          {node.error}
        </p>
      </section>
    );
  }

  const openArticle = (): void => {
    send?.(`打开 ${node.path}`);
  };

  const trash = (): void => {
    if (busy || article === null) return;
    setBusy(true);
    setError(null);
    void client
      .data({ kind: "sessions.trash", file: article.file })
      .then((result) => {
        if (result.ok) {
          setDone("trashed");
          article.onTrashed();
        } else {
          setError(result.error);
        }
      })
      .finally(() => setBusy(false));
  };

  return (
    <section className="bear-art bear-card">
      <header>
        <b>{articleStrings.title}</b>
        <span className="bear-ri-grow" />
        {send !== null && (
          <button type="button" className="bear-btn bear-btn-ghost" onClick={openArticle}>
            {articleStrings.open}
          </button>
        )}
      </header>
      <p className="bear-art-name">
        《{node.title}》 · {articleStrings.meta(node.words)}
      </p>
      <p className="bear-art-where">{articleStrings.where(node.path)}</p>
      {done !== null ? (
        <p className="bear-art-ask">{done === "trashed" ? articleStrings.trashed : articleStrings.kept}</p>
      ) : (
        article !== null && (
          <>
            <p className="bear-art-ask">{articleStrings.ask}</p>
            <div className="bear-art-acts">
              <button type="button" className="bear-btn bear-btn-secondary" disabled={busy} onClick={trash}>
                {articleStrings.trash}
              </button>
              <button type="button" className="bear-btn bear-btn-ghost" onClick={() => setDone("kept")}>
                {articleStrings.keep}
              </button>
            </div>
          </>
        )
      )}
      {error !== null && (
        <p className="bear-art-ask" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
