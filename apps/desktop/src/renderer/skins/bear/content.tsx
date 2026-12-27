import { memo, useContext, useMemo, useState, type ReactNode } from "react";
import katex from "katex";
import { markdownToHastCached } from "../../core/content/markdown-cache.js";
import type { ContentNode } from "../../core/content/nodes.js";
import { strings } from "../../core/strings.js";
import { contentStrings } from "../../core/chat/content-strings.js";
import { hastToReact } from "../../core/content/hast-react.js";
import { diagramKind } from "../../core/content/diagram-kind.js";
import { diagramStrings } from "../../core/content/diagram-strings.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { ContentActionsContext } from "../../core/content/actions.js";
import { useTermIndex, useTermMarks } from "../../core/terms/context.js";
import { markTerms } from "../../core/terms/mark-terms.js";
import { typesetHast } from "../../core/content/typeset.js";
import type { TermIndex } from "../../core/terms/term-index.js";
import { MermaidCanvas } from "./diagram-canvas.js";
import { DiagramDialog } from "./diagram-dialog.js";
import { ArticleCard } from "./article-card.js";
import { fixDoubledSlashes } from "@shared/math-segments.js";

export { mermaidTheme } from "./diagram-canvas.js";
export { ContentActionsContext } from "../../core/content/actions.js";
import { ReadingCard } from "./reading-card.js";

interface NodeProps {
  node: ContentNode;
  streaming?: boolean;
}

/** Render typeset prose from a Markdown node using the shared HAST pipeline. */
export const Markdown = memo(function Markdown({
  markdown,
  terms,
  index,
}: {
  markdown: string;
  terms?: ReadonlySet<string> | null;
  index?: TermIndex | null;
}) {
  const tree = useMemo(() => {
    const parsed = markdownToHastCached(markdown);
    const marked = terms === undefined || terms === null || terms.size === 0 ? parsed : markTerms(parsed, terms, index ?? null);
    return typesetHast(marked, { glue: "bear-glue", number: "bear-num" });
  }, [markdown, terms, index]);
  const output = useMemo(() => hastToReact(tree), [tree]);
  return <>{output}</>;
});

/** A GFM table: thin `--rule` lines, no background. */
function Table({ header, rows }: { header: string[]; rows: string[][] }) {
  return (
    <table className="bear-table">
      <caption>{strings.content.tableCaption}</caption>
      <thead>
        <tr>
          {header.map((cell, index) => (
            <th key={index} scope="col">
              <Markdown markdown={cell} />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr key={rowIndex}>
            {row.map((cell, cellIndex) => (
              <td key={cellIndex}>
                <Markdown markdown={cell} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A fenced code block: `--code-bg`, 4px radius, 13px monospaced. */
function CodeBlock({ language, code }: { language: string; code: string }) {
  return (
    <pre className="bear-code" data-language={language}>
      <code>{code}</code>
    </pre>
  );
}

/** A terminal character diagram in the half-width BearDiagramMono face. */
function Diagram({ code }: { code: string }) {
  return (
    <pre className="bear-diagram" data-kind="diagram">
      <code>{code}</code>
    </pre>
  );
}

/** A KaTeX display formula, ink on paper. */
function MathBlock({ latex }: { latex: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(fixDoubledSlashes(latex), { displayMode: true, throwOnError: false, output: "html" });
    } catch (cause) {
      return `<pre>${cause instanceof Error ? cause.message : String(cause)}</pre>`;
    }
  }, [latex]);
  return (
    <div className="bear-math" aria-label={strings.content.mathLabel} dangerouslySetInnerHTML={{ __html: html }} />
  );
}

function MermaidBlock({ code }: { code: string }) {
  const actions = useContext(ContentActionsContext);
  const [saved, setSaved] = useState(false);
  const [zoom, setZoom] = useState(false);
  const kind = diagramKind(code);
  const send = actions !== null && actions.readOnly !== true ? actions.send : null;
  return (
    <figure className="bear-dgm bear-card bear-card--flush">
      <header>
        <b>{diagramStrings.title}</b>
        {kind !== null && <span>{diagramStrings.kind(kind)}</span>}
        <span className="bear-ri-grow" />
        {send !== null && (
          <button
            type="button"
            className="bear-btn bear-btn-ghost"
            disabled={saved}
            onClick={() => {
              send(
                withActionMarker(
                  diagramStrings.savePrompt(code),
                  "save-diagram",
                  kind === null ? undefined : { slug: null, title: kind },
                ),
              );
              setSaved(true);
            }}
          >
            {saved ? diagramStrings.saved : diagramStrings.save}
          </button>
        )}
        <button type="button" className="bear-btn bear-btn-ghost" onClick={() => setZoom(true)}>
          {diagramStrings.zoom}
        </button>
      </header>
      <div className="bear-dgm-body">
        <MermaidCanvas code={code} />
      </div>
      {zoom && <DiagramDialog code={code} kind={kind} onClose={() => setZoom(false)} />}
    </figure>
  );
}

/**
 * Render one classified content node.
 *
 * `question` callouts are routed to the Exercise slot by core before they reach
 * here; the remaining callouts (note/warning) become rule-lined boxes.
 */
export function BearContentNode({ node }: NodeProps): ReactNode {
  const marks = useTermMarks(node);
  const nodeIndex = useTermIndex(node);
  switch (node.kind) {
    case "code":
      return <CodeBlock language={node.language} code={node.code} />;
    case "diagram":
      return <Diagram code={node.code} />;
    case "mermaid":
      return <MermaidBlock code={node.code} />;
    case "math-block":
      return <MathBlock latex={node.latex} />;
    case "reading":
      return <ReadingCard node={node} />;
    case "table":
      return <Table header={node.header} rows={node.rows} />;
    case "article-saved":
      return <ArticleCard node={node} />;
    case "callout":
      return (
        <div className="bear-callout" data-tone={node.calloutType}>
          <div className="bear-callout-head">
            {node.title ||
              (node.calloutType === "warning" ? strings.content.warningLabel : strings.content.noticeLabel)}
          </div>
          <Markdown markdown={node.body} terms={marks} index={nodeIndex} />
        </div>
      );
    case "markdown":
      return <Markdown markdown={node.markdown} terms={marks} index={nodeIndex} />;
    case "pending":
      return (
        <div className="bear-pending" role="status">
          {contentStrings.pending[node.what]}
        </div>
      );
    default:
      return null;
  }
}
