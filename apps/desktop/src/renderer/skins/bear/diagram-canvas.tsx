import { useEffect, useId, useRef, useState } from "react";
import mermaid from "mermaid";
import { strings } from "../../core/strings.js";
import { useDark } from "./use-dark.js";

export function mermaidTheme(dark: boolean, useMaxWidth = true) {
  const ink = dark ? "#ededeb" : "#1f2124";
  const line = dark ? "#8a8f96" : "#6b6f75";
  const node = dark ? "#1f3352" : "#e9f4fe";
  const nodeBorder = dark ? "#8ab4f8" : "#0a65a0";
  return {
    startOnLoad: false,
    securityLevel: "strict" as const,
    suppressErrorRendering: true,
    theme: "base" as const,
    fontFamily: '-apple-system, "PingFang SC", sans-serif',
    themeVariables: {
      background: dark ? "#1c1c1b" : "#fbfbfa",
      mainBkg: node,
      primaryColor: node,
      primaryBorderColor: nodeBorder,
      nodeBorder,
      primaryTextColor: ink,
      textColor: ink,
      titleColor: ink,
      lineColor: line,
      secondaryColor: dark ? "#203528" : "#e8f5ec",
      tertiaryColor: dark ? "#2a2417" : "#fdf3e2",
      clusterBkg: dark ? "#232322" : "#f5f5f4",
      clusterBorder: dark ? "#62625f" : "#bcbcb8",
      edgeLabelBackground: dark ? "#1c1c1b" : "#ffffff",
      noteBkgColor: dark ? "#2a2417" : "#fdf3e2",
      noteTextColor: ink,
      actorTextColor: ink,
      signalTextColor: ink,
      labelTextColor: ink,
      actorBkg: node,
      actorBorder: nodeBorder,
      signalColor: line,
      actorLineColor: line,
      fontSize: "13px",
    },
    flowchart: {
      htmlLabels: false,
      useMaxWidth,
      curve: "basis" as const,
      padding: 12,
      nodeSpacing: 36,
      rankSpacing: 44,
    },
    themeCSS:
      ".node rect, .node polygon { rx: 10px; ry: 10px; } .edgePath path { stroke-width: 1.3px; } .edgeLabel rect { opacity: 1 !important; }",
  };
}

export function MermaidCanvas({ code, large = false }: { code: string; large?: boolean }) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const dark = useDark();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    mermaid.initialize(mermaidTheme(dark, !large));
    void mermaid
      .render(`bear-mermaid-${reactId}-${dark ? "d" : "l"}${large ? "-z" : ""}`, code)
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
  }, [code, reactId, dark, large]);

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
