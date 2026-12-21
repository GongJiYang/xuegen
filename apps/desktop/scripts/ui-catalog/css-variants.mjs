import postcss from "postcss";

const BEAR_ROOT = '[data-skin="bear"]';
const DARK_QUERY = /prefers-color-scheme:\s*dark/i;
const ASSET_URL = /url\(\s*["']?\.\/assets\/([^"')]+)["']?\s*\)/g;

function inKeyframes(rule) {
  let current = rule.parent;
  while (current) {
    if (current.type === "atrule" && /keyframes$/i.test(current.name)) return true;
    current = current.parent;
  }
  return false;
}

function darkSelectors(selectors) {
  const notLight = [];
  const forced = [];
  let changed = false;
  for (const selector of selectors) {
    if (!selector.includes(BEAR_ROOT)) {
      notLight.push(selector);
      continue;
    }
    changed = true;
    notLight.push(selector.split(BEAR_ROOT).join(`${BEAR_ROOT}:not([data-theme="light"])`));
    forced.push(selector.split(BEAR_ROOT).join(`${BEAR_ROOT}[data-theme="dark"]`));
  }
  return { notLight, forced, changed };
}

function rewriteDarkMedia(root) {
  root.walkAtRules("media", (atRule) => {
    if (!DARK_QUERY.test(atRule.params)) return;
    const forcedRules = [];
    atRule.walkRules((rule) => {
      if (inKeyframes(rule)) return;
      const result = darkSelectors(rule.selectors);
      if (!result.changed) return;
      rule.selectors = result.notLight;
      const clone = rule.clone({ selectors: result.forced });
      forcedRules.push(clone);
    });
    let anchor = atRule;
    for (const clone of forcedRules) {
      anchor.parent.insertAfter(anchor, clone);
      anchor = clone;
    }
  });
}

function duplicateHoverRules(root) {
  root.walkRules((rule) => {
    if (inKeyframes(rule)) return;
    const hovered = rule.selectors.filter((selector) => selector.includes(":hover"));
    if (hovered.length === 0) return;
    const selectors = hovered.map((selector) => selector.split(":hover").join("[data-force-hover]"));
    const clone = rule.clone({ selectors });
    rule.parent.insertAfter(rule, clone);
  });
}

export function catalogCss(skinCssText) {
  const root = postcss.parse(skinCssText);
  rewriteDarkMedia(root);
  duplicateHoverRules(root);
  return root.toString();
}

export function referencedAssets(skinCssText) {
  const root = postcss.parse(skinCssText);
  const files = new Set();
  root.walkDecls((decl) => {
    ASSET_URL.lastIndex = 0;
    let match;
    while ((match = ASSET_URL.exec(decl.value))) files.add(match[1]);
  });
  return [...files].sort();
}
