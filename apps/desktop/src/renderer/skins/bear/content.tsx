/**
 * Bear content renderers.
 *
 * Maps each `ContentNode` core classifies to the skin's markup (bear.md §3):
 * typeset prose via the core HAST pipeline, a thin-ruled table, a code block on
 * `--code-bg`, a character diagram in the half-width `BearDiagramMono` face
 * (7/8 of the body size; Chinese falls back to PingFang SC), a KaTeX
 * formula, a Mermaid graph themed with only ink/paper, and callouts with a rule
 * line. `question` callouts never reach here: core routes them to Exercise.
 */

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import katex from "katex";
import mermaid from "mermaid";
import { markdownToHast } from "../../core/content/markdown-to-hast.js";
import type { ContentNode } from "../../core/content/nodes.js";
import { strings } from "../../core/strings.js";
import { contentStrings } from "../../core/chat/content-strings.js";
import { hastToReact } from "../../core/content/hast-react.js";
import { useTermMarks } from "../../core/terms/context.js";
import { markTerms } from "../../core/terms/mark-terms.js";
import { useDark } from "./use-dark.js";
import { ReadingCard } from "./reading-card.js";

interface NodeProps {
  node: ContentNode;
  streaming?: boolean;
}

/** Render typeset prose from a Markdown node using the shared HAST pipeline. */
export function Markdown({ markdown, terms }: { markdown: string; terms?: ReadonlySet<string> | null }) {
  const tree = useMemo(() => {
    const parsed = markdownToHast(markdown);
    return terms === undefined || terms === null || terms.size === 0 ? parsed : markTerms(parsed, terms);
  }, [markdown, terms]);
  return <>{hastToReact(tree)}</>;
}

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
      return katex.renderToString(latex, { displayMode: true, throwOnError: false, output: "html" });
    } catch (cause) {
      return `<pre>${cause instanceof Error ? cause.message : String(cause)}</pre>`;
    }
  }, [latex]);
  return (
    <div className="bear-math" aria-label={strings.content.mathLabel} dangerouslySetInnerHTML={{ __html: html }} />
  );
}

/**
 * The Bear Mermaid theme: ink lines and text on paper, nothing else. Mermaid
 * cannot read CSS variables, so the palette is written as literals mirroring
 * `skin.css` — light on gray-1, dark on the inverted scale.
 */
export function mermaidTheme(dark: boolean) {
  return {
    startOnLoad: false,
    securityLevel: "strict" as const,
    suppressErrorRendering: true,
    theme: "base" as const,
    fontFamily: '-apple-system, "PingFang SC", sans-serif',
    themeVariables: {
      background: dark ? "#1c1c1b" : "#fbfbfa",
      mainBkg: dark ? "#1c1c1b" : "#fbfbfa",
      primaryColor: dark ? "#1c1c1b" : "#fbfbfa",
      primaryBorderColor: dark ? "#ededeb" : "#1f2124",
      nodeBorder: dark ? "#ededeb" : "#1f2124",
      primaryTextColor: dark ? "#ededeb" : "#1f2124",
      textColor: dark ? "#ededeb" : "#1f2124",
      titleColor: dark ? "#ededeb" : "#1f2124",
      lineColor: dark ? "#a9a9a3" : "#1f2124",
      secondaryColor: dark ? "#232322" : "#f5f5f4",
      tertiaryColor: dark ? "#232322" : "#f5f5f4",
      clusterBkg: dark ? "#232322" : "#f5f5f4",
      clusterBorder: dark ? "#62625f" : "#bcbcb8",
      edgeLabelBackground: dark ? "#161615" : "#fbfbfa",
      noteBkgColor: dark ? "#232322" : "#f5f5f4",
      noteTextColor: dark ? "#ededeb" : "#1f2124",
      actorTextColor: dark ? "#ededeb" : "#1f2124",
      signalTextColor: dark ? "#ededeb" : "#1f2124",
      labelTextColor: dark ? "#ededeb" : "#1f2124",
      actorBkg: dark ? "#1c1c1b" : "#fbfbfa",
      actorBorder: dark ? "#a9a9a3" : "#1f2124",
      signalColor: dark ? "#a9a9a3" : "#1f2124",
      actorLineColor: dark ? "#a9a9a3" : "#1f2124",
      fontSize: "13px",
    },
    flowchart: { htmlLabels: false, useMaxWidth: true },
  };
}

/** A Mermaid diagram in the two-colour theme; falls back to the source. */
function MermaidBlock({ code }: { code: string }) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const dark = useDark();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    mermaid.initialize(mermaidTheme(dark));
    void mermaid
      .render(`bear-mermaid-${reactId}-${dark ? "d" : "l"}`, code)
      .then(({ svg }) => {
        if (cancelled || !container) return;
        container.innerHTML = svg;
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (container) container.innerHTML = "";
    };
  }, [code, reactId, dark]);

  if (failed) {
    return (
      <figure className="bear-mermaid" aria-label={strings.content.diagramLabel}>
        <p role="alert">{strings.content.mermaidError}</p>
        <pre className="bear-code">
          <code>{code}</code>
        </pre>
      </figure>
    );
  }
  return <div className="bear-mermaid" ref={containerRef} aria-label={strings.content.diagramLabel} />;
}

/**
 * Render one classified content node.
 *
 * `question` callouts are routed to the Exercise slot by core before they reach
 * here; the remaining callouts (note/warning) become rule-lined boxes.
 */
export function BearContentNode({ node }: NodeProps): ReactNode {
  const marks = useTermMarks(node);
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
    case "callout":
      return (
        <div className="bear-callout" data-tone={node.calloutType}>
          <div className="bear-callout-head">
            {node.title ||
              (node.calloutType === "warning" ? strings.content.warningLabel : strings.content.noticeLabel)}
          </div>
          <Markdown markdown={node.body} terms={marks} />
        </div>
      );
    case "markdown":
      return <Markdown markdown={node.markdown} terms={marks} />;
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
