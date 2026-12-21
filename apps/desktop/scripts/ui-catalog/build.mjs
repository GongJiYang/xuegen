import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scanCss } from "./scan-css.mjs";
import { scanTsx } from "./scan-tsx.mjs";
import { SCREENS, screenOf } from "./screens.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const GROUPS = JSON.parse(readFileSync(join(HERE, "groups.json"), "utf8"));
const GROUP_ORDER = [
  "主按钮（实心）",
  "次按钮（描边）",
  "文字链按钮",
  "图标/选择控件",
  "胶囊/标签按钮",
  "标签页/分段按钮",
  "列表行/单元格按钮",
  "无框按钮",
  "通用",
  "输入框",
  "浮条",
  "弹框菜单",
  "卡片",
  "标签胶囊",
  "分隔线",
  "列表行",
  "空状态",
  "滚动区",
  "其它",
];
const VAR_RE = /var\(\s*(--[A-Za-z0-9_-]+)/g;
const BEAR_CLASS_RE = /(?:^|[^A-Za-z0-9_-])(bear-[A-Za-z0-9_-]+)/g;

function cmp(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function uniqueSorted(values) {
  return [...new Set(values)].sort(cmp);
}

function sortedBy(items, keys) {
  return [...items].sort((a, b) => {
    for (const key of keys) {
      const result = cmp(String(a[key] ?? ""), String(b[key] ?? ""));
      if (result !== 0) return result;
    }
    return 0;
  });
}

function lastCompound(selector) {
  let start = 0;
  let depth = 0;
  let quote = null;
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i];
    if (quote) {
      if (ch === quote && selector[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(" || ch === "[") {
      depth += 1;
      continue;
    }
    if (ch === ")" || ch === "]") {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0 && (ch === ">" || ch === "+" || ch === "~" || /\s/.test(ch))) start = i + 1;
  }
  return selector.slice(start).trim();
}

function withoutParens(value) {
  let result = "";
  let depth = 0;
  let quote = null;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quote) {
      if (depth === 0) result += ch;
      if (ch === quote && value[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      if (depth === 0) result += ch;
      continue;
    }
    if (ch === "(") {
      depth += 1;
      continue;
    }
    if (ch === ")") {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) result += ch;
  }
  return result;
}

const STATE_MATCHERS = [
  ["hover", /:hover(?![A-Za-z0-9_-])/],
  ["active", /:active(?![A-Za-z0-9_-])/],
  ["focus", /:(?:focus|focus-visible|focus-within)(?![A-Za-z0-9_-])/],
  ["disabled", /:disabled(?![A-Za-z0-9_-])/],
  ["checked", /:checked(?![A-Za-z0-9_-])/],
  ["aria", /\[aria-/],
  ["data", /\[data-/],
  ["is", /\.is-/],
  ["open", /\[open(?=[\s=\]])/],
];

function stateOfSelector(selector) {
  const compound = withoutParens(lastCompound(selector));
  const matched = STATE_MATCHERS.find(([, pattern]) => pattern.test(compound));
  return matched ? matched[0] : null;
}

function classesInSelector(selector) {
  const found = [];
  BEAR_CLASS_RE.lastIndex = 0;
  let match;
  while ((match = BEAR_CLASS_RE.exec(selector))) found.push(match[1]);
  return found;
}

export function buildInventory({ css, cssFiles, tsxFiles }) {
  const sources =
    Array.isArray(cssFiles) && cssFiles.length > 0
      ? cssFiles
      : [{ file: "skin.css", text: css ?? "" }];
  const joined = sources.map((source) => source.text).join("\n");
  const ranges = [];
  let nextLine = 1;
  for (const source of sources) {
    const lineCount = source.text.split("\n").length;
    ranges.push({ file: source.file, start: nextLine, end: nextLine + lineCount - 1 });
    nextLine += lineCount;
  }
  const locate = (line) => {
    for (const range of ranges) {
      if (line >= range.start && line <= range.end) {
        return { file: range.file, line: line - range.start + 1 };
      }
    }
    return { file: ranges[ranges.length - 1]?.file ?? "skin.css", line };
  };
  const scanned = scanCss(joined);
  for (const rule of scanned.rules) Object.assign(rule, locate(rule.line));
  for (const frame of scanned.keyframes) {
    Object.assign(frame, locate(frame.line));
    for (const use of frame.uses) Object.assign(use, locate(use.line));
  }
  for (const item of scanned.transitions) Object.assign(item, locate(item.line));
  for (const group of Object.values(scanned.hardcoded)) {
    for (const item of group) Object.assign(item, locate(item.line));
  }
  const allClasses = new Set();
  const componentRules = new Map();

  for (const rule of scanned.rules) {
    for (const cls of rule.classes) allClasses.add(cls);
    if (!rule.subject) continue;
    allClasses.add(rule.subject);
    const entry = {
      selector: rule.selector,
      file: rule.file,
      line: rule.line,
      media: rule.media,
      scoped: rule.scoped,
      props: rule.props,
    };
    if (!componentRules.has(rule.subject)) componentRules.set(rule.subject, []);
    componentRules.get(rule.subject).push(entry);
  }

  const usage = new Map();
  const dynamicSet = new Set();
  const files = Array.isArray(tsxFiles) ? tsxFiles : [];
  for (const item of files) {
    const file = item.file;
    const text = item.text ?? item.source ?? "";
    const found = scanTsx(text, file);
    for (const entry of found) {
      if (entry.dynamic) dynamicSet.add(`${file}\u0000${entry.line}`);
      if (entry.cls && entry.cls.startsWith("bear-")) {
        allClasses.add(entry.cls);
        if (!usage.has(entry.cls)) usage.set(entry.cls, []);
        usage.get(entry.cls).push({
          file,
          line: entry.line,
          tag: entry.tag ?? (entry.kind === "query" ? "querySelector" : null),
          screen: screenOf(file),
        });
      }
    }
  }

  const components = [...allClasses]
    .sort(cmp)
    .map((cls) => {
      const rules = sortedBy(componentRules.get(cls) ?? [], ["file", "line", "selector"]);
      const base = {};
      const scopedOverrides = [];
      const states = [];
      for (const rule of rules) {
        const state = stateOfSelector(rule.selector);
        if (state) states.push({ state, selector: rule.selector, file: rule.file, line: rule.line, props: rule.props });
        else if (rule.scoped) scopedOverrides.push({ selector: rule.selector, file: rule.file, line: rule.line, props: rule.props });
        else Object.assign(base, rule.props);
      }
      const inheritsSize = !("height" in base || "min-height" in base || "font-size" in base || "font" in base);
      const rawUsed = usage.get(cls) ?? [];
      const usedMap = new Map();
      for (const item of rawUsed) {
        const key = `${item.file}\u0000${item.line}\u0000${item.tag}\u0000${item.screen}`;
        if (!usedMap.has(key)) usedMap.set(key, item);
      }
      const usedIn = [...usedMap.values()].sort(
        (a, b) => cmp(a.file, b.file) || a.line - b.line || cmp(String(a.tag), String(b.tag)) || cmp(a.screen, b.screen),
      );
      return {
        cls,
        group: GROUPS[cls] ?? "其它",
        rules,
        base,
        scopedOverrides,
        states,
        inheritsSize,
        usedIn,
        screens: uniqueSorted(usedIn.map((item) => item.screen)),
      };
    });

  const tokens = scanned.tokens.map((token) => {
    const row = { name: token.name, light: token.light, dark: token.dark, uses: token.uses };
    if (token.overrides) row.overrides = token.overrides;
    return row;
  });

  const groups = GROUP_ORDER.map((name) => {
    const members = components
      .filter((component) => component.group === name)
      .map((component) => component.cls)
      .sort(cmp);
    const spread = {};
    for (const prop of ["font-size", "height", "border-radius", "padding"]) {
      spread[prop] = uniqueSorted(
        members.map((cls) => {
          const component = components.find((item) => item.cls === cls);
          return component && component.base[prop] !== undefined ? component.base[prop] : "继承";
        }),
      );
    }
    return { name, members, spread };
  }).filter((group) => group.members.length > 0);

  const tokenNames = new Set(tokens.map((token) => token.name));
  const componentByName = new Map(components.map((component) => [component.cls, component]));
  const screens = {};
  for (const screen of SCREENS) {
    const classes = components
      .filter((component) => component.screens.includes(screen))
      .map((component) => component.cls)
      .sort(cmp);
    const classSet = new Set(classes);
    const tokenSet = new Set();
    for (const cls of classes) {
      const component = componentByName.get(cls);
      for (const rule of component?.rules ?? []) {
        for (const value of Object.values(rule.props)) {
          VAR_RE.lastIndex = 0;
          let match;
          while ((match = VAR_RE.exec(value))) {
            if (tokenNames.has(match[1])) tokenSet.add(match[1]);
          }
        }
      }
    }
    const keyframeSet = new Set();
    for (const frame of scanned.keyframes) {
      for (const use of frame.uses) {
        if (classesInSelector(use.selector).some((cls) => classSet.has(cls))) keyframeSet.add(frame.name);
      }
    }
    screens[screen] = {
      classes,
      tokens: [...tokenSet].sort(cmp),
      keyframes: [...keyframeSet].sort(cmp),
    };
  }

  const dynamic = [...dynamicSet]
    .map((key) => {
      const [file, line] = key.split("\u0000");
      return { file, line: Number(line) };
    })
    .sort((a, b) => cmp(a.file, b.file) || a.line - b.line);

  return {
    version: 1,
    tokens,
    components,
    groups,
    keyframes: scanned.keyframes,
    transitions: sortedBy(scanned.transitions, ["file", "line", "selector", "property"]),
    hardcoded: {
      fontSize: sortedBy(scanned.hardcoded.fontSize, ["file", "line", "selector", "value"]),
      radius: sortedBy(scanned.hardcoded.radius, ["file", "line", "selector", "value"]),
      color: sortedBy(scanned.hardcoded.color, ["file", "line", "selector", "value"]),
    },
    screens,
    dynamic,
  };
}
