import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// @ts-expect-error 脚本是无类型的 ESM，测试按路径导入
import { scanCss } from "../../scripts/ui-catalog/scan-css.mjs";
// @ts-expect-error 脚本是无类型的 ESM，测试按路径导入
import { scanTsx } from "../../scripts/ui-catalog/scan-tsx.mjs";
// @ts-expect-error 脚本是无类型的 ESM，测试按路径导入
import { buildInventory } from "../../scripts/ui-catalog/build.mjs";
// @ts-expect-error 脚本是无类型的 ESM，测试按路径导入
import { screenOf } from "../../scripts/ui-catalog/screens.mjs";
// @ts-expect-error 脚本是无类型的 ESM，测试按路径导入
import { parseArgs } from "../../scripts/ui-catalog/args.mjs";
// @ts-expect-error 脚本是无类型的 ESM，测试按路径导入
import { catalogCss } from "../../scripts/ui-catalog/css-variants.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const rendererDir = here;
const bearDir = join(rendererDir, "skins/bear");

describe("scanCss", () => {
  const css = [
    '[data-skin="bear"]{--ink:#000;--gray-1:#fff}',
    '[data-skin="bear"] .bear-a{font-size:12px;color:var(--ink)}',
    ".bear-x .bear-a{height:28px}",
    ":where(.bear-b, .bear-c):hover{color:red}",
    "@media (prefers-color-scheme: dark){[data-skin=\"bear\"]{--ink:#fff}}",
    "@keyframes k{from{opacity:0}}",
    ".bear-d{animation:k 120ms ease-out}",
    ".bear-e{transition: color 120ms ease-out, background 160ms}",
  ].join("\n");
  const result = scanCss(css);

  it("收集浅色与深色 token 以及 var 引用次数", () => {
    const ink = result.tokens.find((t: { name: string }) => t.name === "--ink");
    expect(ink).toMatchObject({ name: "--ink", light: "#000", dark: "#fff", uses: 1 });
    const gray = result.tokens.find((t: { name: string }) => t.name === "--gray-1");
    expect(gray).toMatchObject({ light: "#fff", dark: null });
  });

  it("拆分规则、类名、主题与 scoped", () => {
    const a1 = result.rules.find((r: { selector: string; line: number }) => r.selector === '[data-skin="bear"] .bear-a');
    expect(a1).toMatchObject({ line: 2, media: null, classes: ["bear-a"], subject: "bear-a", scoped: false });
    expect(a1.props).toEqual({ "font-size": "12px", color: "var(--ink)" });
    const a2 = result.rules.find((r: { selector: string; line: number }) => r.selector === ".bear-x .bear-a");
    expect(a2).toMatchObject({ line: 3, classes: ["bear-x", "bear-a"], subject: "bear-a", scoped: true });
    const where = result.rules.filter((r: { selector: string }) => r.selector.includes(":where"));
    expect(where).toHaveLength(1);
    expect(where[0]).toMatchObject({ line: 4, classes: ["bear-b", "bear-c"] });
  });

  it("解析 keyframes、animation 使用点与 transition 项", () => {
    expect(result.keyframes).toHaveLength(1);
    const k = result.keyframes[0];
    expect(k).toMatchObject({ name: "k", line: 6, steps: { from: { opacity: "0" } } });
    expect(k.uses).toHaveLength(1);
    expect(k.uses[0]).toMatchObject({
      selector: ".bear-d",
      line: 7,
      duration: "120ms",
      easing: "ease-out",
      iteration: "1",
      media: null,
    });
    expect(result.transitions).toHaveLength(2);
    expect(result.transitions[0]).toMatchObject({
      selector: ".bear-e",
      line: 8,
      property: "color",
      duration: "120ms",
      easing: "ease-out",
      media: null,
    });
    expect(result.transitions[1]).toMatchObject({ property: "background", duration: "160ms", easing: null });
  });

  it("统计硬编码字号、圆角与颜色", () => {
    expect(result.hardcoded.fontSize).toEqual([{ selector: '[data-skin="bear"] .bear-a', line: 2, value: "12px" }]);
    expect(result.hardcoded.color).toEqual([]);
  });
});

describe("scanTsx", () => {
  const src = [
    'const C = "bear-from-const";',
    'const t = <button className="bear-btn-primary is-on">x</button>;',
    "const p = <div className={`bear-pb-cell${x}`} />;",
    'const q = <p className={done ? "bear-cy is-done" : "bear-cy"} />;',
    'const j = <span className={["bear-a", "bear-b"].join(" ")} />;',
    "const k = <div className={C} />;",
    'const el = document.querySelector(".bear-article-pane");',
  ].join("\n");
  const entries = scanTsx(src, "fixture.tsx");

  it("解析字面量、模板、三元、数组 join 与常量", () => {
    expect(entries).toContainEqual({ cls: "bear-btn-primary", line: 2, tag: "button", dynamic: false });
    expect(entries).toContainEqual({ cls: "bear-pb-cell", line: 3, tag: "div", dynamic: true });
    expect(entries).toContainEqual({ cls: "bear-cy", line: 4, tag: "p", dynamic: false });
    expect(entries).toContainEqual({ cls: "bear-a", line: 5, tag: "span", dynamic: false });
    expect(entries).toContainEqual({ cls: "bear-b", line: 5, tag: "span", dynamic: false });
    expect(entries).toContainEqual({ cls: "bear-from-const", line: 6, tag: "div", dynamic: false });
    expect(entries).toContainEqual({ cls: "bear-article-pane", line: 7, tag: null, dynamic: false, kind: "query" });
  });
});

describe("buildInventory", () => {
  const css = [
    '[data-skin="bear"]{--ink:#111}',
    '[data-skin="bear"] .bear-btn-primary{color:var(--ink);font-size:12px}',
    '[data-skin="bear"] .bear-csend{height:30px}',
    '[data-skin="bear"] .bear-btn-primary{height:20px}',
  ].join("\n");
  const tsxFiles = [
    {
      file: "skins/bear/canvas-view.tsx",
      text: '<button className="bear-btn-primary">go</button>',
    },
  ];
  const inventory = buildInventory({ css, tsxFiles });

  it("同样输入两次输出一致", () => {
    const again = buildInventory({ css, tsxFiles });
    expect(JSON.stringify(inventory)).toBe(JSON.stringify(again));
  });

  it("无尺寸的按钮 inheritsSize 为 true，带尺寸的为 false", () => {
    const primary = inventory.components.find((c: { cls: string }) => c.cls === "bear-btn-primary");
    expect(primary.inheritsSize).toBe(false);
    const send = inventory.components.find((c: { cls: string }) => c.cls === "bear-csend");
    expect(send.inheritsSize).toBe(false);
    const noSize = buildInventory({
      css: '[data-skin="bear"] .bear-btn-primary{color:red}',
      tsxFiles: [],
    }).components.find((c: { cls: string }) => c.cls === "bear-btn-primary");
    expect(noSize.inheritsSize).toBe(true);
  });

  it("状态规则不进基础属性，按状态单独列出", () => {
    const css = [
      '[data-skin="bear"] .bear-a{background:blue}',
      '[data-skin="bear"] .bear-a:disabled{background:gray;color:var(--gray-8)}',
      '[data-skin="bear"] .bear-a.is-on{color:red}',
    ].join("\n");
    const inventory = buildInventory({ css, tsxFiles: [] });
    const component = inventory.components.find((c: { cls: string }) => c.cls === "bear-a");
    expect(component.base).toEqual({ background: "blue" });
    expect(component.states).toHaveLength(2);
    expect(component.states).toContainEqual(expect.objectContaining({
      state: "disabled",
      selector: '[data-skin="bear"] .bear-a:disabled',
      props: { background: "gray", color: "var(--gray-8)" },
    }));
    expect(component.states).toContainEqual(expect.objectContaining({
      state: "is",
      selector: '[data-skin="bear"] .bear-a.is-on',
      props: { color: "red" },
    }));
  });

  it("状态识别覆盖悬停、按下、聚焦、选中、无障碍、数据与展开", () => {
    const css = [
      '[data-skin="bear"] .bear-a{color:blue}',
      '[data-skin="bear"] .bear-a:hover{color:h}',
      '[data-skin="bear"] .bear-a:active{color:a}',
      '[data-skin="bear"] .bear-a:focus-visible{color:f}',
      '[data-skin="bear"] .bear-a:focus-within{color:w}',
      '[data-skin="bear"] .bear-a:checked{color:c}',
      '[data-skin="bear"] .bear-a[aria-pressed="true"]{color:aria}',
      '[data-skin="bear"] .bear-a[data-on]{color:data}',
      '[data-skin="bear"] .bear-a[open]{color:open}',
    ].join("\n");
    const inventory = buildInventory({ css, tsxFiles: [] });
    const component = inventory.components.find((c: { cls: string }) => c.cls === "bear-a");
    expect(component.base).toEqual({ color: "blue" });
    expect(component.states.map((item: { state: string }) => item.state).sort()).toEqual([
      "active",
      "aria",
      "checked",
      "data",
      "focus",
      "focus",
      "hover",
      "open",
    ]);
  });

  it("inheritsSize 不受状态规则影响", () => {
    const css = [
      '[data-skin="bear"] .bear-a{background:blue}',
      '[data-skin="bear"] .bear-a:disabled{height:20px;font-size:12px}',
    ].join("\n");
    const inventory = buildInventory({ css, tsxFiles: [] });
    const component = inventory.components.find((c: { cls: string }) => c.cls === "bear-a");
    expect(component.inheritsSize).toBe(true);
  });

  it("组件收集用法与界面，组内 spread 列出不同值与继承", () => {
    const primary = inventory.components.find((c: { cls: string }) => c.cls === "bear-btn-primary");
    expect(primary.usedIn).toEqual([
      { file: "skins/bear/canvas-view.tsx", line: 1, tag: "button", screen: "上课画布" },
    ]);
    const group = inventory.groups.find((g: { name: string }) => g.name === "主按钮（实心）");
    expect(group.members).toEqual(["bear-btn-primary", "bear-csend"]);
    expect(group.spread["font-size"]).toEqual(["12px", "继承"]);
    expect(group.spread.height).toEqual(["20px", "30px"]);
    expect(group.spread["border-radius"]).toEqual(["继承"]);
    expect(screenOf("skins/bear/canvas-view.tsx")).toBe("上课画布");
    expect(screenOf("skins/bear/unknown-file.tsx")).toBe("其它");
  });
});

describe("parseArgs", () => {
  it("默认输出路径，--out 覆盖，缺值报错", () => {
    expect(parseArgs([], "/default/inventory.json")).toEqual({ out: "/default/inventory.json" });
    expect(parseArgs(["--out", "/tmp/catalog.json"], "/default/inventory.json")).toEqual({
      out: "/tmp/catalog.json",
    });
    expect(() => parseArgs(["--out"], "/default/inventory.json")).toThrow();
  });
});

describe("真实文件冒烟", () => {
  it("skin.css keyframes 20 个、tokens 至少 60 个", () => {
    const css = readFileSync(join(bearDir, "skin.css"), "utf8");
    const scanned = scanCss(css);
    expect(scanned.keyframes).toHaveLength(20);
    expect(scanned.tokens.length).toBeGreaterThanOrEqual(60);
  });

  it("真实 tsx 里 bear-btn-primary 被 canvas- 开头的文件使用", () => {
    const css = readFileSync(join(bearDir, "skin.css"), "utf8");
    const files = readdirSync(join(rendererDir, "skins/bear"))
      .filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"))
      .map((name) => ({
        file: `skins/bear/${name}`,
        text: readFileSync(join(bearDir, name), "utf8"),
      }));
    const inventory = buildInventory({ css, tsxFiles: files });
    const primary = inventory.components.find((c: { cls: string }) => c.cls === "bear-btn-primary");
    expect(primary).toBeTruthy();
    expect(
      primary.usedIn.some((u: { file: string }) => (u.file.split("/").pop() ?? "").startsWith("canvas-")),
    ).toBe(true);
  });
});


describe("catalogCss", () => {
  const css = [
    '[data-skin="bear"]{--ink:#000}',
    '@media (prefers-color-scheme: dark){[data-skin="bear"]{--ink:#fff}}',
    '[data-skin="bear"] .bear-a:hover{color:red}',
    '[data-skin="bear"] .bear-b:not(:disabled):hover{color:red}',
    '[data-skin="bear"] .bear-c{color:blue}',
  ].join("\n");
  const result = catalogCss(css);

  it("深色 media 改写选择器并补一份强制深色规则", () => {
    expect(result).toContain('@media (prefers-color-scheme: dark)');
    expect(result).toContain('[data-skin="bear"]:not([data-theme="light"]){--ink:#fff}');
    expect(result).toContain('[data-skin="bear"][data-theme="dark"]{--ink:#fff}');
  });

  it("给含 :hover 的选择器追加 data-force-hover 副本", () => {
    expect(result).toContain('[data-skin="bear"] .bear-a:hover{color:red}');
    expect(result).toContain('[data-skin="bear"] .bear-a[data-force-hover]{color:red}');
    expect(result).toContain('[data-skin="bear"] .bear-b:not(:disabled)[data-force-hover]{color:red}');
  });

  it("不含 hover 的规则不复制", () => {
    expect(result.match(/\.bear-c\{color:blue\}/g)).toHaveLength(1);
    expect(result.match(/\.bear-c\[data-force-hover\]/g)).toBeNull();
  });
});
