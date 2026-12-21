import ts from "typescript";

const CLASS_RE = /(?:^|[^A-Za-z0-9_-])(bear-[A-Za-z0-9_-]+)/g;
const QUERY_RE = /\.(bear-[A-Za-z0-9_-]+)/g;

function lineOf(sourceFile, node) {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

function extractClasses(text) {
  const classes = [];
  CLASS_RE.lastIndex = 0;
  let match;
  while ((match = CLASS_RE.exec(text))) classes.push(match[1]);
  return classes;
}

function uniqueStrings(values) {
  return [...new Set(values)];
}

function combine(parts) {
  let results = [""];
  for (const raw of parts) {
    if (raw === null) return null;
    const part = Array.isArray(raw) ? raw : [raw];
    const next = [];
    for (const prefix of results) {
      for (const value of part) next.push(prefix + value);
      if (next.length > 64) return null;
    }
    results = next;
  }
  return results;
}

export function scanTsx(sourceText, fileName) {
  const sourceFile = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const consts = new Map();
  const entries = [];
  const seen = new Set();

  function addEntry(entry) {
    const key = JSON.stringify(entry);
    if (seen.has(key)) return;
    seen.add(key);
    entries.push(entry);
  }

  function collectConsts(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      if (!consts.has(node.name.text)) consts.set(node.name.text, node.initializer);
    }
    ts.forEachChild(node, collectConsts);
  }
  collectConsts(sourceFile);

  function resolveIdentifier(name, seenNames) {
    if (seenNames.has(name) || !consts.has(name)) return null;
    const nextSeen = new Set(seenNames);
    nextSeen.add(name);
    return resolveExpression(consts.get(name), nextSeen);
  }

  function resolveTemplate(node, seenNames) {
    const parts = [node.head.text];
    for (const span of node.templateSpans) {
      const spanValue = resolveExpression(span.expression, seenNames);
      if (!Array.isArray(spanValue)) return { values: null, staticFragments: collectTemplateFragments(node) };
      parts.push(spanValue);
      parts.push(span.literal.text);
    }
    const values = combine(parts);
    return { values, staticFragments: values === null ? collectTemplateFragments(node) : null };
  }

  function collectTemplateFragments(node) {
    const fragments = [node.head.text];
    for (const span of node.templateSpans) fragments.push(span.literal.text);
    return fragments;
  }

  function resolveArrayValues(node, seenNames) {
    if (!node) return null;
    if (ts.isArrayLiteralExpression(node)) {
      const parts = node.elements.map((element) => resolveExpression(element, seenNames));
      return parts.every((part) => Array.isArray(part)) ? parts.flat() : null;
    }
    if (ts.isIdentifier(node)) {
      const resolved = resolveIdentifier(node.text, seenNames);
      return Array.isArray(resolved) ? resolved : null;
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const name = node.expression.name.text;
      if (name === "filter") {
        const values = resolveArrayValues(node.expression.expression, seenNames);
        return values === null ? null : values.filter((value) => Boolean(value));
      }
    }
    return null;
  }

  function resolveExpression(node, seenNames = new Set()) {
    if (!node) return null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
    if (ts.isParenthesizedExpression(node)) return resolveExpression(node.expression, seenNames);
    if (ts.isIdentifier(node)) return resolveIdentifier(node.text, seenNames);
    if (ts.isTemplateExpression(node)) {
      const { values } = resolveTemplate(node, seenNames);
      return values;
    }
    if (ts.isConditionalExpression(node)) {
      const left = resolveExpression(node.whenTrue, seenNames);
      const right = resolveExpression(node.whenFalse, seenNames);
      if (Array.isArray(left) && Array.isArray(right)) return uniqueStrings([...left, ...right]);
      if (left === null && right === null) return null;
      return { conditionalParts: [left, right] };
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = resolveExpression(node.left, seenNames);
      const right = resolveExpression(node.right, seenNames);
      if (left === null || right === null || !Array.isArray(left) || !Array.isArray(right)) return null;
      return combine([left, right]);
    }
    if (ts.isArrayLiteralExpression(node)) {
      const parts = node.elements.map((element) => resolveExpression(element, seenNames));
      if (parts.some((part) => part === null || !Array.isArray(part))) return null;
      return uniqueStrings(parts.flat());
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      let name = null;
      let target = null;
      if (ts.isIdentifier(callee)) name = callee.text;
      else if (ts.isPropertyAccessExpression(callee)) {
        name = callee.name.text;
        target = callee.expression;
      }
      const args = node.arguments;
      if (name === "join" && target) {
        const strings = resolveArrayValues(target, seenNames);
        if (strings !== null) return [strings.join(" ")];
        return null;
      }
      if (name && ["cx", "clsx", "classNames", "cn"].includes(name)) {
        const parts = [];
        let unstable = false;
        for (const arg of args) {
          const value = resolveExpression(arg, seenNames);
          if (Array.isArray(value)) parts.push(value);
          else if (value === null) {
            if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) parts.push([arg.text]);
            else unstable = true;
          } else parts.push([String(value)]);
        }
        const joined = parts.map((part) => part.join(" ")).join(" ");
        if (joined) return unstable ? [joined] : [joined];
        return null;
      }
    }
    return null;
  }

  function normalizeResolved(resolved) {
    if (resolved === null) return { values: [], dynamic: false, unresolved: true };
    if (Array.isArray(resolved)) return { values: resolved, dynamic: false, unresolved: false };
    if (resolved.conditionalParts) {
      const values = [];
      let unresolved = false;
      let dynamic = false;
      for (const part of resolved.conditionalParts) {
        const normalized = normalizeResolved(part);
        values.push(...normalized.values);
        if (normalized.unresolved) unresolved = true;
        if (normalized.dynamic) dynamic = true;
      }
      return { values, dynamic, unresolved };
    }
    return { values: [], dynamic: false, unresolved: true };
  }

  function handleClassName(attribute, tag) {
    const init = attribute.initializer;
    if (!init) return;
    const line = lineOf(sourceFile, attribute);
    let expression = null;
    if (ts.isStringLiteral(init)) {
      const classes = extractClasses(init.text);
      for (const cls of classes) addEntry({ cls, line, tag, dynamic: false });
      return;
    }
    if (ts.isJsxExpression(init)) expression = init.expression;
    if (!expression) return;
    if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
      for (const cls of extractClasses(expression.text)) addEntry({ cls, line, tag, dynamic: false });
      return;
    }
    if (ts.isTemplateExpression(expression)) {
      const { values, staticFragments } = resolveTemplate(expression, new Set());
      if (values !== null) {
        for (const cls of uniqueStrings(values.flatMap(extractClasses))) addEntry({ cls, line, tag, dynamic: false });
        return;
      }
      const fragments = staticFragments.flatMap(extractClasses);
      const classes = uniqueStrings(fragments);
      for (const cls of classes) addEntry({ cls, line, tag, dynamic: true });
      if (classes.length === 0) addEntry({ cls: null, line, tag, dynamic: true });
      return;
    }
    const normalized = normalizeResolved(resolveExpression(expression));
    const classes = uniqueStrings(normalized.values.flatMap(extractClasses));
    for (const cls of classes) addEntry({ cls, line, tag, dynamic: normalized.dynamic });
    if (normalized.unresolved) addEntry({ cls: null, line, tag, dynamic: true });
  }

  function visit(node) {
    if (ts.isJsxAttribute(node) && node.name.getText(sourceFile) === "className") {
      const attributes = node.parent;
      const element = attributes?.parent;
      let tag = null;
      if (element && (ts.isJsxOpeningElement(element) || ts.isJsxSelfClosingElement(element))) {
        tag = element.tagName?.getText(sourceFile) ?? null;
      }
      handleClassName(node, tag);
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      let name = null;
      if (ts.isPropertyAccessExpression(callee)) name = callee.name.text;
      else if (ts.isIdentifier(callee)) name = callee.text;
      if ((name === "querySelector" || name === "querySelectorAll") && node.arguments.length > 0) {
        const arg = node.arguments[0];
        let text = null;
        if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) text = arg.text;
        if (text !== null) {
          QUERY_RE.lastIndex = 0;
          let match;
          while ((match = QUERY_RE.exec(text))) {
            addEntry({ cls: match[1], line: lineOf(sourceFile, node), tag: null, dynamic: false, kind: "query" });
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return entries;
}
