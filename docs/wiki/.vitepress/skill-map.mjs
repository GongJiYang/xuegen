function stripQuotes(value) {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' || first === "'") && first === last) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

export function parseFrontmatter(text) {
  const result = {};
  const normalized = text.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return result;
  }
  const end = normalized.indexOf("\n---", 4);
  if (end === -1) {
    return result;
  }
  const body = normalized.slice(4, end);
  for (const line of body.split("\n")) {
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    if (key === "") continue;
    result[key] = stripQuotes(line.slice(colon + 1));
  }
  return result;
}

function stepsUsingSkill(steps, skill) {
  return steps.filter((step) => Array.isArray(step.skills) && step.skills.includes(skill));
}

function checkSection(steps, lanes, catalog, label, missingHint) {
  const problems = [];
  const laneSet = new Set(lanes);
  for (const step of steps) {
    if (!laneSet.has(step.lane)) {
      problems.push(`${label}步骤「${step.name}」的道「${step.lane}」不在 lanes 里。`);
    }
    for (const skill of step.skills ?? []) {
      if (!catalog.has(skill)) {
        problems.push(`${label}步骤「${step.name}」用了「${skill}」，但${missingHint}`);
      }
    }
  }
  for (const skill of catalog) {
    if (stepsUsingSkill(steps, skill).length === 0) {
      problems.push(`${label}技能「${skill}」在目录里，但没有一步用到。`);
    }
  }
  return problems;
}

export function checkSkillMap(map, skillNames) {
  const problems = [];
  const app = map.app ?? {};
  problems.push(
    ...checkSection(app.steps ?? [], app.lanes ?? [], new Set(skillNames), "", "skills/ 里没有这个技能。"),
  );

  const dev = map.dev ?? {};
  if (dev.steps) {
    const devCatalog = new Set(Object.keys(dev.skills ?? {}));
    problems.push(
      ...checkSection(dev.steps, dev.lanes ?? [], devCatalog, "开发时", "dev.skills 里没有说明。"),
    );
  }
  return problems;
}

export function shorten(text) {
  if (!text) return "";
  const candidates = [text.indexOf("。"), text.indexOf("；")].filter(
    (index) => index !== -1,
  );
  let out = text;
  if (candidates.length > 0) {
    out = text.slice(0, Math.min(...candidates)) + "。";
  }
  const chars = Array.from(out);
  if (chars.length > 60) {
    return chars.slice(0, 60).join("") + "…";
  }
  return out;
}

export function usedBy(steps, skill) {
  return steps
    .filter((step) => Array.isArray(step.skills) && step.skills.includes(skill))
    .map((step) => step.name);
}
