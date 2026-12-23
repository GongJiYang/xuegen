import { describe, expect, it } from "vitest";
import { extractHtmlTitle, htmlToMarkdown } from "./html-markdown.js";

describe("htmlToMarkdown", () => {
  it("prefers article, drops chrome and keeps headings, paragraphs, lists, code, links and table text", () => {
    const html = `<!doctype html><html><head>
      <title>Example &amp; Page</title>
      <script>alert("bad")</script><style>.x{}</style>
    </head><body>
      <header>site header</header><nav>site nav</nav>
      <main>main outside</main>
      <article>
        <h1>Real Title</h1>
        <p>First paragraph with <a href="/more">a link</a> and <code>inline()</code>.</p>
        <ul><li>Item one</li><li>Item two</li></ul>
        <pre><code>const x = 1 &lt; 2;</code></pre>
        <table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>
        <aside>side note</aside><form><input value="x"></form>
        <iframe src="https://bad"></iframe><noscript>no script</noscript>
        <footer>article footer</footer>
      </article>
    </body></html>`;
    const converted = htmlToMarkdown(html, "https://example.com/post");
    expect(converted.title).toBe("Example & Page");
    expect(converted.markdown).toContain("# Real Title");
    expect(converted.markdown).toContain("First paragraph with [a link](https://example.com/more)");
    expect(converted.markdown).toContain("`inline()`");
    expect(converted.markdown).toContain("- Item one");
    expect(converted.markdown).toContain("```\nconst x = 1 < 2;\n```");
    expect(converted.markdown).toContain("A | B");
    expect(converted.markdown).toContain("1 | 2");
    for (const dropped of ["alert", ".x{}", "site header", "site nav", "main outside", "side note", "no script", "article footer"]) {
      expect(converted.markdown, dropped).not.toContain(dropped);
    }
  });

  it("uses main when there is no article and keeps LaTeX annotation content", () => {
    const html = `<html><head><title>Math</title></head><body><main>
      <p>Formula: <math display="block"><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">\\frac{a}{b}</annotation></semantics></math></p>
    </main></body></html>`;
    const converted = htmlToMarkdown(html, "https://example.com/math");
    expect(converted.markdown).toContain("Formula:");
    expect(converted.markdown).toContain("\\frac{a}{b}");
  });

  it("extracts a fallback title from h1", () => {
    expect(extractHtmlTitle("<html><body><h1>Heading <em>One</em></h1></body></html>")).toBe("Heading One");
  });

  it("drops empty links, empty table rows and turns single-cell rows into paragraphs", () => {
    const html = `<html><head><title>Tables</title></head><body><article>
      <p>Before <a href="https://example.com/empty"></a> after.</p>
      <table>
        <tr><td><a href="https://example.com/empty"></a></td><td></td></tr>
        <tr><td>Only cell</td></tr>
        <tr><td>A</td><td>B</td></tr>
      </table>
    </article></body></html>`;
    const converted = htmlToMarkdown(html, "https://example.com/tables");
    expect(converted.markdown).not.toContain("[](");
    expect(converted.markdown).not.toMatch(/^\s*\|/m);
    expect(converted.markdown).toContain("Before after.");
    expect(converted.markdown).toContain("Only cell");
    expect(converted.markdown).not.toContain("Only cell |");
    expect(converted.markdown).toContain("A | B");
  });

  it("keeps a title only once when the body starts with the same heading", () => {
    const html = `<html><head><title>Same Title</title></head><body><article><h1>Same Title</h1><p>Body text</p></article></body></html>`;
    const converted = htmlToMarkdown(html, "https://example.com/same");
    expect(converted.title).toBe("Same Title");
    expect(converted.markdown).not.toContain("# Same Title");
    expect(converted.markdown).toContain("Body text");
  });
});
