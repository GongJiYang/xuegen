import type { RouteReadReply, RouteReadRequest } from "../shared/route-read.js";

export const ROUTE_READ_CHARS = 120000;

const SYSTEM_PROMPT =
  "你是学根的计划读取助手，只把用户的学习计划读成一份路线草稿 JSON，不写别的字、不加代码块；只依据给的文本，读不出来的不要编；不联网。";

const FORMAT = `只输出一个 JSON 对象，字段：
{"version":1,"title":"计划标题","source":{"ref":"<来源>","lines":{"cycles":行号,"cycleWeeks":行号,"recovery":行号,"deepPerWeek":行号},"missed":["没读出来或先不排的内容，一句话一条，带行号"]},
 "cycleWeeks":每个周期几周(正整数),"deepPerWeek":每周几个深度学习块(正整数),
 "recovery":{"every":每几个周期后,"weeks":休几周} 或 null,
 "cycles":[{"id":"C1","main":["主项科目"],"aux":["辅助科目"]}, …],
 "materials":[{"subject":"科目","title":"书名","shelf":null,"ref":"计划里写的出处","chapters":null,"lessons":null,"practice":null}]}
规则：deepPerWeek 是每周的深度学习块数：计划写「每周 N 天深度学习 / 深度推进」就写 N；完全读不出时写 4，并在 missed 里加一条「每周深度块没写明，先按 4 个」。cycles 写整条路线的全部周期，按顺序 C1、C2…；科目名尽量用「库里已有的科目」里的写法；materials 只写计划里明确点名了书或课程的科目，没有就写 []；lines 里读不出的那项省略。`;

function numberLines(plan: string): string {
  return plan
    .split("\n")
    .map((line, index) => `${index + 1}: ${line}`)
    .join("\n")
    .slice(0, ROUTE_READ_CHARS);
}

export function routeReadPrompt(input: {
  plan: string;
  sourceRef: string;
  route: string | null;
  subjects: string[];
}): { systemPrompt: string; user: string } {
  const route = input.route === null ? "（还没有路线页）" : input.route;
  const subjects = input.subjects.length === 0 ? "（还没有科目）" : input.subjects.join("、");
  const user =
    `<计划 来源="${input.sourceRef}">\n${numberLines(input.plan)}\n</计划>\n\n` +
    `<现在的路线页>\n${route}\n</现在的路线页>\n\n` +
    `库里已有的科目：${subjects}\n\n` +
    FORMAT;
  return { systemPrompt: SYSTEM_PROMPT, user };
}

export function extractJson(raw: string): string | null {
  let text = raw.trim();
  const fence = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/.exec(text);
  if (fence) text = (fence[1] ?? "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end < start) return null;
  return text.slice(start, end + 1);
}

export interface RouteReadDeps {
  readPlan(request: RouteReadRequest): Promise<{ plan: string; sourceRef: string }>;
  readRoute(): Promise<string | null>;
  subjects(): Promise<string[]>;
  complete(systemPrompt: string, user: string): Promise<string>;
  save(slug: string, json: string): Promise<{ ok: true } | { ok: false; error: string }>;
}

async function saveError(deps: RouteReadDeps, slug: string, json: string): Promise<string | null> {
  const saved = await deps.save(slug, json);
  return saved.ok ? null : saved.error;
}

export async function runRouteRead(request: RouteReadRequest, deps: RouteReadDeps): Promise<RouteReadReply> {
  const okReply = (): RouteReadReply => ({
    type: "route-read-reply",
    requestId: request.requestId,
    ok: true,
    slug: request.slug,
  });
  const failReply = (error: string): RouteReadReply => ({
    type: "route-read-reply",
    requestId: request.requestId,
    ok: false,
    error,
  });
  try {
    const { plan, sourceRef } = await deps.readPlan(request);
    const route = await deps.readRoute();
    const subjects = await deps.subjects();
    const prompt = routeReadPrompt({ plan, sourceRef, route, subjects });
    const first = extractJson(await deps.complete(prompt.systemPrompt, prompt.user));
    const firstError = first === null ? "没有读出 JSON" : await saveError(deps, request.slug, first);
    if (firstError === null) return okReply();
    const retryUser = `${prompt.user}\n\n上一次的输出有问题：${firstError}。请改正后重新只输出 JSON。`;
    const second = extractJson(await deps.complete(prompt.systemPrompt, retryUser));
    const secondError = second === null ? "没有读出 JSON" : await saveError(deps, request.slug, second);
    if (secondError !== null) return failReply(secondError);
    return okReply();
  } catch (error) {
    return failReply(error instanceof Error ? error.message : String(error));
  }
}
