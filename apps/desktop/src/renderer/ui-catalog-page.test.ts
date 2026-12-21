import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const pageDir = join(here, "../../../../docs/wiki/public/ui-catalog");
const catalogCss = readFileSync(join(pageDir, "catalog.css"), "utf8");
const catalogJs = readFileSync(join(pageDir, "catalog.js"), "utf8");
const indexHtml = readFileSync(join(pageDir, "index.html"), "utf8");
const bodyMarkup = indexHtml.replace(/^[\s\S]*<body>/, "").replace(/<\/body>[\s\S]*$/, "").replace(/<script src="\.\/catalog\.js"><\/script>/, "");

const inventory = {
  version: 1,
  tokens: [],
  components: [
    {
      cls: "bear-ap-submit",
      group: "主按钮（实心）",
      rules: [
        {
          selector: '[data-skin="bear"] .bear-ap-acts .bear-ap-submit',
          line: 5986,
          media: null,
          scoped: true,
          props: { height: "34px", padding: "0 16px" },
        },
      ],
      base: {},
      scopedOverrides: [
        {
          selector: '[data-skin="bear"] .bear-ap-acts .bear-ap-submit',
          line: 5986,
          props: { height: "34px", padding: "0 16px" },
        },
      ],
      states: [
        {
          state: "hover",
          selector: '[data-skin="bear"] .bear-ap-submit:hover',
          line: 5987,
          props: { background: "var(--accent-12)" },
        },
        {
          state: "disabled",
          selector: '[data-skin="bear"] .bear-ap-submit:disabled',
          line: 5988,
          props: { background: "var(--gray-4)", color: "var(--gray-8)" },
        },
      ],
      inheritsSize: true,
      usedIn: [],
      screens: [],
    },
    {
      cls: "bear-csend",
      group: "主按钮（实心）",
      rules: [
        {
          selector: '[data-skin="bear"] .bear-csend',
          line: 709,
          media: null,
          scoped: false,
          props: { width: "30px", height: "30px", "border-radius": "50%" },
        },
      ],
      base: { width: "30px", height: "30px", "border-radius": "50%" },
      scopedOverrides: [],
      states: [],
      inheritsSize: false,
      usedIn: [],
      screens: [],
    },
    {
      cls: "bear-icon",
      group: "图标/选择控件",
      rules: [
        {
          selector: '[data-skin="bear"] .bear-icon',
          line: 710,
          media: null,
          scoped: false,
          props: { width: "24px", height: "24px" },
        },
      ],
      base: { width: "24px", height: "24px" },
      scopedOverrides: [],
      states: [],
      inheritsSize: false,
      usedIn: [],
      screens: [],
    },
    {
      cls: "bear-very-long-name",
      group: "文字链按钮",
      rules: [
        {
          selector:
            '[data-skin="bear"] .bear-very-long-ancestor-wrapper .bear-very-long-name',
          file: "base.css",
          line: 101,
          media: null,
          scoped: false,
          props: { color: "red" },
        },
      ],
      base: { color: "red" },
      scopedOverrides: [],
      inheritsSize: true,
      usedIn: [],
      screens: [],
    },
    {
      cls: "bear-input",
      group: "输入框",
      rules: [
        {
          selector: '[data-skin="bear"] .bear-input',
          line: 102,
          media: null,
          scoped: false,
          props: { height: "32px" },
        },
      ],
      base: { height: "32px" },
      scopedOverrides: [],
      inheritsSize: false,
      usedIn: [],
      screens: [],
    },
    {
      cls: "bear-fixed",
      group: "浮条",
      rules: [
        {
          selector: '[data-skin="bear"] .bear-fixed',
          line: 103,
          media: null,
          scoped: false,
          props: { position: "fixed" },
        },
      ],
      base: { position: "fixed" },
      scopedOverrides: [],
      inheritsSize: true,
      usedIn: [],
      screens: [],
    },
  ],
  groups: [
    {
      name: "主按钮（实心）",
      members: ["bear-ap-submit", "bear-csend"],
      spread: { "font-size": ["继承"], height: ["30px", "34px"], "border-radius": ["50%", "继承"] },
    },
    {
      name: "图标/选择控件",
      members: ["bear-icon"],
      spread: { "font-size": ["继承"], height: ["24px"], "border-radius": ["继承"] },
    },
    {
      name: "文字链按钮",
      members: ["bear-very-long-name"],
      spread: { "font-size": ["继承"], height: ["继承"], "border-radius": ["继承"] },
    },
    {
      name: "输入框",
      members: ["bear-input"],
      spread: { "font-size": ["继承"], height: ["32px"], "border-radius": ["继承"] },
    },
    {
      name: "浮条",
      members: ["bear-fixed"],
      spread: { "font-size": ["继承"], height: ["继承"], "border-radius": ["继承"] },
    },
  ],
  keyframes: [],
  transitions: [],
  hardcoded: { fontSize: [], radius: [], color: [] },
  screens: { 上课画布: { classes: [], tokens: [], keyframes: [] } },
  dynamic: [],
};

const waitForCard = async () => {
  for (let index = 0; index < 50; index += 1) {
    if (document.querySelector(".cat-card")) return;
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  }
};

describe("界面样式目录页", () => {
  const originalFetch = window.fetch;
  let style: HTMLStyleElement;

  beforeEach(() => {
    document.body.innerHTML = bodyMarkup;
    style = document.createElement("style");
    style.textContent = ".bear-fixed{position:fixed}";
    document.head.appendChild(style);
    window.fetch = (async () => ({
      ok: true,
      json: async () => inventory,
    })) as unknown as typeof window.fetch;
  });

  afterEach(() => {
    window.fetch = originalFetch;
    style.remove();
    document.body.innerHTML = "";
  });

  it("示例按组给固定中文，输入框用占位文字，没有基础规则时包上祖先类", async () => {
    window.eval(catalogJs);
    await waitForCard();
    const submit = document.getElementById("cat-card-bear-ap-submit");
    const sample = submit?.querySelector("[data-example]");
    expect(sample?.textContent).toBe("开始上课");
    expect(sample?.parentElement?.className).toBe("bear-ap-acts");
    expect(submit?.querySelector(".cat-spec")?.textContent).toContain(
      "没有自己的基础规则，只在下面这些地方被定义",
    );
    const input = document.getElementById("cat-card-bear-input");
    expect(input?.querySelector("[data-example]")?.getAttribute("placeholder")).toBe("输入…");
  });

  it("卡片在基础属性下面列出状态规则与行号", async () => {
    window.eval(catalogJs);
    await waitForCard();
    const submit = document.getElementById("cat-card-bear-ap-submit");
    const subs = Array.from(submit?.querySelectorAll(".cat-spec > .cat-sub") ?? []).map(
      (node) => node.textContent,
    );
    expect(subs.indexOf("状态")).toBeGreaterThan(subs.indexOf("基础属性"));
    const items = Array.from(submit?.querySelectorAll(".cat-states li") ?? []);
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain("悬停");
    expect(items[0]?.textContent).toContain("background: var(--accent-12)");
    expect(items[0]?.querySelector(".cat-line-ref")?.textContent).toBe("skin.css:5987");
    expect(items[1]?.textContent).toContain("禁用");
    expect(items[1]?.textContent).toContain("background: var(--gray-4)");
  });

  it("圆形主按钮的示例文字用箭头，图标组用叉", async () => {
    window.eval(catalogJs);
    await waitForCard();
    expect(
      document.getElementById("cat-card-bear-ap-submit")?.querySelector("[data-example]")?.textContent,
    ).toBe("开始上课");
    expect(
      document.getElementById("cat-card-bear-csend")?.querySelector("[data-example]")?.textContent,
    ).toBe("↑");
    expect(
      document.getElementById("cat-card-bear-icon")?.querySelector("[data-example]")?.textContent,
    ).toBe("×");
  });

  it("固定定位的示例改成相对卡片左上角，页面不保留 fixed", async () => {
    window.eval(catalogJs);
    await waitForCard();
    const sample = document
      .getElementById("cat-card-bear-fixed")
      ?.querySelector("[data-example]") as HTMLElement | null;
    expect(sample?.style.position).toBe("absolute");
    expect(sample?.style.top).toBe("8px");
    expect(sample?.style.left).toBe("8px");
  });

  it("去哪改与在别处被改显示短选择器，悬停标题带完整路径与完整选择器", async () => {
    window.eval(catalogJs);
    await waitForCard();
    const submit = document.getElementById("cat-card-bear-ap-submit");
    const override = submit?.querySelector(".cat-overrides li");
    expect(override?.querySelector("code")?.textContent).toBe(".bear-ap-acts .bear-ap-submit");
    expect(override?.textContent).toContain("height: 34px；padding: 0 16px");
    const overrideRef = override?.querySelector(".cat-line-ref") as HTMLElement | null;
    expect(overrideRef?.textContent).toBe("skin.css:5986");
    expect(overrideRef?.dataset.copy).toBe(
      "apps/desktop/src/renderer/skins/bear/skin.css:5986",
    );
    expect(overrideRef?.title).toContain(
      "apps/desktop/src/renderer/skins/bear/skin.css:5986",
    );
    expect(overrideRef?.title).toContain('[data-skin="bear"] .bear-ap-acts .bear-ap-submit');

    const long = document.getElementById("cat-card-bear-very-long-name");
    const edit = long?.querySelector(".cat-edit li");
    const editCode = edit?.querySelector("code")?.textContent ?? "";
    expect(Array.from(editCode).length).toBeLessThanOrEqual(40);
    expect(editCode.endsWith("…")).toBe(true);
    expect(editCode.startsWith("[data-skin")).toBe(false);
    const editRef = edit?.querySelector(".cat-line-ref") as HTMLElement | null;
    expect(editRef?.title).toContain(".bear-very-long-ancestor-wrapper .bear-very-long-name");
    expect(editRef?.textContent).toBe("base.css:101");
    expect(editRef?.dataset.copy).toBe(
      "apps/desktop/src/renderer/skins/bear/base.css:101",
    );
  });

  it("手机导航按钮点了才展开目录", async () => {
    window.eval(catalogJs);
    await waitForCard();
    const nav = document.getElementById("cat-nav") as HTMLElement;
    const toggle = document.getElementById("cat-nav-toggle") as HTMLButtonElement;
    expect(toggle.textContent).toBe("目录 ▾");
    expect(nav.classList.contains("cat-open")).toBe(false);
    toggle.click();
    expect(nav.classList.contains("cat-open")).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
  });

  it("样式里表格固定布局、示例容器裁切并建立定位参照、手机左栏可折叠", () => {
    expect(catalogCss).toMatch(/\.cat-props\{[^}]*table-layout:fixed/);
    expect(catalogCss).toMatch(/\.cat-props td:first-child\{[^}]*width:120px/);
    const stage = /\.cat-stage \[data-bear-scale\]\{([^}]*)\}/.exec(catalogCss)?.[1] ?? "";
    expect(stage).toContain("position:relative");
    expect(stage).toContain("overflow:hidden");
    expect(stage).toContain("contain:layout paint");
    expect(stage).toContain("transform:translateZ(0)");
    expect(stage).toContain("min-height:64px");
    expect(catalogCss).toMatch(/code\{[^}]*overflow-wrap:anywhere[^}]*word-break:break-word/);
    expect(catalogCss).toMatch(/@media \(max-width:760px\)\{[\s\S]*\.cat-nav-body\{display:none/);
    expect(catalogCss).toMatch(/\.cat-nav\.cat-open \.cat-nav-body\{display:flex/);
    const grids = [...catalogCss.matchAll(/grid-template-columns:([^;}]*)/g)].map((match) => match[1] ?? "");
    expect(grids.length).toBeGreaterThan(0);
    expect(grids.every((value) => value.includes("minmax(0,"))).toBe(true);
  });
});
