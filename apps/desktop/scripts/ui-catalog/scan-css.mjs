import postcss from "postcss";

const BEAR_CLASS_RE = /\.(bear-[A-Za-z0-9_-]+)/g;
const VAR_RE = /var\(\s*(--[A-Za-z0-9_-]+)/g;
const TIME_RE = /^-?(?:\d+|\d*\.\d+)(?:ms|s)$/i;
const EASE_RE = /^(?:ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end)$/i;
const HEX_OR_COLOR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/i;

function unique(values) {
  return [...new Set(values)];
}

function mediaOf(node) {
  let current = node.parent;
  const medias = [];
  while (current) {
    if (current.type === "atrule" && current.name === "media") {
      medias.unshift(current.params.trim());
    }
    current = current.parent;
  }
  return medias.length > 0 ? medias.join(" and ") : null;
}

function inKeyframes(rule) {
  let current = rule.parent;
  while (current) {
    if (current.type === "atrule" && /keyframes$/i.test(current.name)) return true;
    current = current.parent;
  }
  return false;
}

function splitTopLevel(value, separator) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quote) {
      if (ch === quote && value[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === separator && depth === 0) {
      parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(value.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

function splitCompounds(selector) {
  const compounds = [];
  let current = "";
  let depth = 0;
  let quote = null;
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i];
    if (quote) {
      current += ch;
      if (ch === quote && selector[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "(" || ch === "[") {
      depth += 1;
      current += ch;
      continue;
    }
    if (ch === ")" || ch === "]") {
      depth = Math.max(0, depth - 1);
      current += ch;
      continue;
    }
    if (depth === 0 && (ch === ">" || ch === "+" || ch === "~" || /\s/.test(ch))) {
      if (current.trim()) compounds.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) compounds.push(current.trim());
  return compounds;
}

function directClasses(compound) {
  const classes = [];
  let depth = 0;
  let quote = null;
  for (let i = 0; i < compound.length; i += 1) {
    const ch = compound[i];
    if (quote) {
      if (ch === quote && compound[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    if (depth === 0 && ch === ".") {
      const match = /^\.(bear-[A-Za-z0-9_-]+)/.exec(compound.slice(i));
      if (match) {
        classes.push(match[1]);
        i += match[0].length - 1;
      }
    }
  }
  return classes;
}

function classesOf(selector) {
  const found = [];
  let match;
  BEAR_CLASS_RE.lastIndex = 0;
  while ((match = BEAR_CLASS_RE.exec(selector))) found.push(match[1]);
  return unique(found);
}

function analyzeSelector(selector) {
  const compounds = splitCompounds(selector);
  const last = compounds[compounds.length - 1] ?? "";
  const direct = directClasses(last);
  const subject = direct.length > 0 ? direct[direct.length - 1] : null;
  const prefix = compounds.slice(0, -1).join(" ");
  const prefixClasses = classesOf(prefix);
  const scoped = prefixClasses.length > 0;
  return { classes: classesOf(selector), subject, scoped };
}

function propsOf(rule) {
  const props = {};
  for (const node of rule.nodes ?? []) {
    if (node.type === "decl") props[node.prop.trim()] = node.value.trim();
  }
  return props;
}

function tokenize(value) {
  const tokens = [];
  let current = "";
  let depth = 0;
  let quote = null;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quote) {
      current += ch;
      if (ch === quote && value[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "(") {
      depth += 1;
      current += ch;
      continue;
    }
    if (ch === ")") {
      depth = Math.max(0, depth - 1);
      current += ch;
      continue;
    }
    if (depth === 0 && /\s/.test(ch)) {
      if (current) tokens.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current) tokens.push(current);
  return tokens;
}

function isEasing(token) {
  return EASE_RE.test(token) || /^(?:cubic-bezier|steps)\(/i.test(token);
}

function parseAnimationItem(value, names) {
  const tokens = tokenize(value.replace(/!important/gi, "").trim());
  if (tokens.length === 0 || tokens.every((token) => token === "none")) return null;
  const name = tokens.find((token) => names.has(token)) ?? null;
  if (!name) return null;
  const rest = tokens.filter((token) => token !== name);
  const duration = rest.find((token) => TIME_RE.test(token)) ?? null;
  const easing = rest.find((token) => isEasing(token)) ?? null;
  let iteration = "1";
  for (const token of rest) {
    if (TIME_RE.test(token) || isEasing(token)) continue;
    if (token === "infinite") {
      iteration = "infinite";
      break;
    }
    if (/^\d+(?:\.\d+)?$/.test(token)) {
      iteration = token;
      break;
    }
  }
  return { name, duration, easing, iteration };
}

function parseTransitionItem(item) {
  const tokens = tokenize(item);
  if (tokens.length === 0) return null;
  if (tokens.length === 1 && tokens[0] === "none") {
    return { property: "none", duration: null, easing: null };
  }
  const property = tokens.find((token) => !TIME_RE.test(token) && !isEasing(token)) ?? tokens[0];
  const duration = tokens.find((token) => TIME_RE.test(token)) ?? null;
  const easing = tokens.find((token) => isEasing(token)) ?? null;
  return { property, duration, easing };
}

function collectTokens(root) {
  const tokens = new Map();
  const ensure = (name) => {
    if (!tokens.has(name)) tokens.set(name, { name, light: null, dark: null, uses: 0 });
    return tokens.get(name);
  };
  const addOverride = (token, selector, value) => {
    if (!token.overrides) token.overrides = [];
    const sampled = token.overrides.find((item) => item.selector === selector && item.value === value);
    if (!sampled) token.overrides.push({ selector, value });
  };

  root.walkRules((rule) => {
    if (inKeyframes(rule)) return;
    const media = mediaOf(rule);
    const selectors = rule.selectors.map((selector) => selector.trim());
    for (const selector of selectors) {
      const isBase = selector === '[data-skin="bear"]';
      const isDark = isBase && media !== null && /prefers-color-scheme:\s*dark/i.test(media);
      const fontOverride = /^\[data-skin="bear"\]\[data-body-font="(kai|song)"\]$/.exec(selector);
      const scaleOverride = /^\[data-skin="bear"\] \.bear-root\[data-bear-scale="([^"]+)"\]$/.exec(selector);
      const isRoot = /^\[data-skin="bear"\] \.bear-root$/.test(selector);
      for (const node of rule.nodes ?? []) {
        if (node.type !== "decl") continue;
        const prop = node.prop.trim();
        if (!prop.startsWith("--")) continue;
        const value = node.value.trim();
        if (isBase) {
          const token = ensure(prop);
          if (isDark) token.dark = value;
          else if (token.light === null) token.light = value;
          continue;
        }
        if (fontOverride && prop === "--font-body") {
          const token = ensure(prop);
          if (token.light === null) token.light = value;
          addOverride(token, selector, value);
          continue;
        }
        if (prop === "--bear-body-size") {
          const token = ensure(prop);
          if (isRoot && token.light === null) {
            token.light = value;
          } else if (scaleOverride) {
            if (token.light === null) token.light = value;
            addOverride(token, selector, value);
          } else if (token.light === null) {
            token.light = value;
          }
        }
      }
    }
  });

  root.walkDecls((decl) => {
    if (!decl.value.includes("var(")) return;
    const names = new Set();
    VAR_RE.lastIndex = 0;
    let match;
    while ((match = VAR_RE.exec(decl.value))) names.add(match[1]);
    for (const name of names) {
      if (tokens.has(name)) tokens.get(name).uses += 1;
    }
  });

  return [...tokens.values()];
}

function collectKeyframes(root) {
  const keyframes = [];
  const byName = new Map();
  root.walkAtRules((atRule) => {
    if (!/keyframes$/i.test(atRule.name)) return;
    const name = atRule.params.trim();
    const steps = {};
    atRule.walkRules((step) => {
      const props = propsOf(step);
      for (const offset of splitTopLevel(step.selector, ",")) {
        steps[offset] = { ...props };
      }
    });
    const entry = { name, line: atRule.source.start.line, steps, uses: [] };
    keyframes.push(entry);
    byName.set(name, entry);
  });

  const names = new Set(byName.keys());
  root.walkRules((rule) => {
    if (inKeyframes(rule)) return;
    const selector = rule.selector.trim();
    const media = mediaOf(rule);
    for (const node of rule.nodes ?? []) {
      if (node.type !== "decl") continue;
      const prop = node.prop.trim();
      if (prop === "animation") {
        for (const part of splitTopLevel(node.value, ",")) {
          const parsed = parseAnimationItem(part, names);
          if (!parsed) continue;
          byName.get(parsed.name).uses.push({
            selector,
            line: node.source.start.line,
            duration: parsed.duration,
            easing: parsed.easing,
            iteration: parsed.iteration,
            media,
          });
        }
      } else if (prop === "animation-name") {
        for (const part of splitTopLevel(node.value, ",")) {
          const name = part.replace(/!important/gi, "").trim();
          if (!byName.has(name)) continue;
          byName.get(name).uses.push({
            selector,
            line: node.source.start.line,
            duration: null,
            easing: null,
            iteration: null,
            media,
          });
        }
      }
    }
  });

  for (const entry of keyframes) {
    entry.uses.sort((a, b) => a.line - b.line || (a.selector < b.selector ? -1 : a.selector > b.selector ? 1 : 0));
  }
  return keyframes;
}

function collectTransitions(root) {
  const transitions = [];
  root.walkRules((rule) => {
    if (inKeyframes(rule)) return;
    const selector = rule.selector.trim();
    const media = mediaOf(rule);
    for (const node of rule.nodes ?? []) {
      if (node.type !== "decl" || node.prop.trim() !== "transition") continue;
      for (const part of splitTopLevel(node.value, ",")) {
        const parsed = parseTransitionItem(part);
        if (!parsed) continue;
        transitions.push({
          selector,
          line: node.source.start.line,
          property: parsed.property,
          duration: parsed.duration,
          easing: parsed.easing,
          media,
        });
      }
    }
  });
  return transitions;
}

function collectRules(root) {
  const rules = [];
  root.walkRules((rule) => {
    if (inKeyframes(rule)) return;
    const media = mediaOf(rule);
    const line = rule.source.start.line;
    const props = propsOf(rule);
    for (const rawSelector of rule.selectors) {
      const selector = rawSelector.trim();
      const info = analyzeSelector(selector);
      rules.push({
        selector,
        line,
        media,
        classes: info.classes,
        subject: info.subject,
        scoped: info.scoped,
        props: { ...props },
      });
    }
  });
  return rules;
}

function collectHardcoded(root) {
  const fontSize = [];
  const radius = [];
  const color = [];
  root.walkRules((rule) => {
    if (inKeyframes(rule)) return;
    const selector = rule.selector.trim();
    for (const node of rule.nodes ?? []) {
      if (node.type !== "decl") continue;
      const prop = node.prop.trim();
      const value = node.value.trim();
      const line = node.source.start.line;
      const hasVar = value.includes("var(");
      if (prop === "font-size" && /\d+(?:\.\d+)?px/i.test(value) && !hasVar) {
        fontSize.push({ selector, line, value });
      }
      if (prop === "border-radius" && /\d+(?:\.\d+)?px/i.test(value) && !hasVar) {
        radius.push({ selector, line, value });
      }
      if (!prop.startsWith("--") && !hasVar && HEX_OR_COLOR_RE.test(value)) {
        color.push({ selector, line, value });
      }
    }
  });
  return { fontSize, radius, color };
}

export function scanCss(text) {
  const root = postcss.parse(text);
  const rules = collectRules(root);
  const tokens = collectTokens(root);
  const keyframes = collectKeyframes(root);
  const transitions = collectTransitions(root);
  const hardcoded = collectHardcoded(root);
  return { tokens, rules, keyframes, transitions, hardcoded };
}
