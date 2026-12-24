import { describe, expect, it } from "vitest";
import type { KeysOverview, SourceKind, SourceRow } from "@shared/model-sources.js";
import {
  hostOf,
  presetOf,
  probeLine,
  removePrompt,
  rowMeta,
  rowParts,
  sourceLabels,
  unreachableIds,
} from "./view.js";
import { keysStrings } from "./strings.js";

function row(patch: Partial<SourceRow> = {}): SourceRow {
  return {
    id: "deepseek",
    name: "DeepSeek 官方",
    kind: "deepseek",
    baseUrl: "https://api.deepseek.com/v1",
    keyTail: "0098",
    keyStored: "keychain",
    test: "ok",
    models: [{ id: "deepseek-chat" }, { id: "deepseek-reasoner" }],
    ...patch,
  };
}

function overview(sources: SourceRow[]): KeysOverview {
  return { available: true, sources, tavilyTail: "", exaTail: "", plainCount: 0 };
}

describe("hostOf", () => {
  it("空地址显示内置地址", () => {
    expect(hostOf("")).toBe(keysStrings.builtinUrl);
  });

  it("取主机的域名和端口", () => {
    expect(hostOf("https://api.deepseek.com/v1")).toBe("api.deepseek.com");
    expect(hostOf("http://127.0.0.1:7864/v1")).toBe("127.0.0.1:7864");
  });

  it("解析不了就原样返回", () => {
    expect(hostOf("not a url")).toBe("not a url");
  });
});

describe("rowMeta", () => {
  it("DeepSeek：能用且有模型", () => {
    const item = row();
    expect(rowMeta(item)).toBe("api.deepseek.com · 密钥 ••••0098 · 能用 · 2 个模型");
  });

  it("网关连不上", () => {
    const item = row({
      id: "gateway",
      kind: "gateway",
      baseUrl: "http://127.0.0.1:7864/v1",
      keyTail: "3f1a",
      test: "unreachable",
      models: [],
    });
    expect(rowMeta(item)).toBe("127.0.0.1:7864 · 密钥 ••••3f1a · 连不上（网关没开？）");
  });

  it("明文密钥、还没测", () => {
    const item = row({
      kind: "openai",
      baseUrl: "https://amr-link.open-design.ai/v1",
      keyStored: "plain",
      keyTail: "91c2",
      test: "untested",
      models: [],
    });
    expect(rowMeta(item)).toBe("amr-link.open-design.ai · 密钥 ••••91c2（没加密） · 还没测过");
  });

  it("没填密钥", () => {
    const item = row({ keyStored: "none", keyTail: "", test: "untested", models: [] });
    expect(rowMeta(item)).toBe("api.deepseek.com · 没填密钥 · 还没测过");
  });

  it("明文但没尾巴也算没填", () => {
    const item = row({ keyStored: "plain", keyTail: "", test: "untested", models: [] });
    expect(rowMeta(item)).toBe("api.deepseek.com · 没填密钥 · 还没测过");
  });

  it("钥匙串不能用时不显示尾巴", () => {
    const item = row({ keyStored: "keychain", keyTail: "", test: "untested", models: [] });
    expect(rowMeta(item)).toBe("api.deepseek.com · 密钥 •••• · 还没测过");
  });

  it("能用但没取到模型时不写模型数", () => {
    const item = row({ models: [] });
    expect(rowMeta(item)).toBe("api.deepseek.com · 密钥 ••••0098 · 能用");
  });

  it("其他状态文案", () => {
    expect(rowMeta(row({ test: "auth", models: [] }))).toContain("密钥不对");
    expect(rowMeta(row({ test: "error", models: [] }))).toContain("出错了");
    expect(rowMeta(row({ kind: "openai", test: "unreachable", models: [] }))).toContain("连不上");
  });

  it("内置地址", () => {
    const item = row({ baseUrl: "", test: "untested", models: [] });
    expect(rowMeta(item)).toBe("内置地址 · 密钥 ••••0098 · 还没测过");
  });
});

describe("rowParts", () => {
  const examples: SourceRow[] = [
    row(),
    row({
      id: "gateway",
      kind: "gateway",
      baseUrl: "http://127.0.0.1:7864/v1",
      keyTail: "3f1a",
      test: "unreachable",
      models: [],
    }),
    row({
      kind: "openai",
      baseUrl: "https://amr-link.open-design.ai/v1",
      keyStored: "plain",
      keyTail: "91c2",
      test: "untested",
      models: [],
    }),
    row({ test: "auth", models: [] }),
    row({ test: "error", models: [] }),
    row({ models: [] }),
    row({ keyStored: "none", keyTail: "", test: "untested", models: [] }),
  ];

  it.each(examples)("三段拼回去等于 rowMeta", (item) => {
    const parts = rowParts(item);
    expect(parts.lead + parts.state + parts.tail).toBe(rowMeta(item));
  });

  it("能用带模型：尾段有模型数，绿色", () => {
    expect(rowParts(row())).toEqual({
      lead: "api.deepseek.com · 密钥 ••••0098 · ",
      state: "能用",
      tone: "ok",
      tail: " · 2 个模型",
    });
  });

  it("能用没模型：尾段为空", () => {
    expect(rowParts(row({ models: [] })).tail).toBe("");
  });

  it("状态对应的颜色", () => {
    expect(rowParts(row({ test: "auth" })).tone).toBe("bad");
    expect(rowParts(row({ test: "unreachable" })).tone).toBe("bad");
    expect(rowParts(row({ test: "error" })).tone).toBe("bad");
    expect(rowParts(row({ test: "untested" })).tone).toBe("dim");
  });
});

describe("probeLine", () => {
  it("能用且取到模型", () => {
    expect(probeLine({ state: "ok", ms: 800, models: ["a", "b"] })).toBe(
      "能用 · 0.8 秒 · 找到 2 个模型",
    );
  });

  it("能用但没取到模型", () => {
    expect(probeLine({ state: "ok", models: [] })).toBe(keysStrings.probeOkEmpty);
  });

  it("能用但不到 0.1 秒按 0.1 秒算", () => {
    expect(probeLine({ state: "ok", ms: 23, models: ["a"] })).toBe("能用 · 0.1 秒 · 找到 1 个模型");
    expect(probeLine({ state: "ok", models: ["a"] })).toBe("能用 · 0.1 秒 · 找到 1 个模型");
  });

  it("其他状态", () => {
    expect(probeLine({ state: "auth", models: [] })).toBe(keysStrings.probeAuth);
    expect(probeLine({ state: "unreachable", models: [] })).toBe(keysStrings.probeUnreachable);
    expect(probeLine({ state: "error", models: [] })).toBe(keysStrings.probeError);
    expect(probeLine({ state: "untested", models: [] })).toBe("");
  });
});

describe("presetOf", () => {
  it("按类型找预设", () => {
    expect(presetOf("deepseek").label).toBe("DeepSeek 官方");
    expect(presetOf("gateway").baseUrl).toBe("http://127.0.0.1:7864/v1");
  });

  it("找不到时退到 openai 预设", () => {
    expect(presetOf("unknown" as SourceKind).kind).toBe("openai");
  });
});

describe("sourceLabels", () => {
  it("null 给空对象", () => {
    expect(sourceLabels(null)).toEqual({});
  });

  it("id 到名字", () => {
    expect(sourceLabels(overview([row(), row({ id: "gw", name: "网关" })]))).toEqual({
      deepseek: "DeepSeek 官方",
      gw: "网关",
    });
  });
});

describe("unreachableIds", () => {
  it("null 给空集合", () => {
    expect(unreachableIds(null).size).toBe(0);
  });

  it("收 unreachable 和 auth", () => {
    const ids = unreachableIds(
      overview([
        row({ id: "a", test: "unreachable" }),
        row({ id: "b", test: "auth" }),
        row({ id: "c", test: "ok" }),
        row({ id: "d", test: "error" }),
        row({ id: "e", test: "untested" }),
      ]),
    );
    expect([...ids].sort()).toEqual(["a", "b"]);
  });
});

describe("removePrompt", () => {
  const current = { provider: "deepseek", id: "deepseek-chat" };
  const models = [
    { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek Chat" },
    { provider: "gw", id: "gw-model", name: "网关模型" },
  ];

  it("当前模型不在这一行：普通确认", () => {
    expect(removePrompt(row(), null, models)).toEqual({
      text: keysStrings.removeAsk("DeepSeek 官方"),
      yes: keysStrings.removeYes,
      switchTo: null,
    });
    expect(removePrompt(row(), { provider: "gw", id: "x" }, models)).toEqual({
      text: keysStrings.removeAsk("DeepSeek 官方"),
      yes: keysStrings.removeYes,
      switchTo: null,
    });
  });

  it("当前模型在这一行：换成第一个别的来源的模型", () => {
    expect(removePrompt(row(), current, models)).toEqual({
      text: keysStrings.removeSwitch("DeepSeek 官方", "网关模型"),
      yes: keysStrings.removeSwitchYes,
      switchTo: { provider: "gw", id: "gw-model" },
    });
  });

  it("没有别的来源可用：删掉就没有模型了", () => {
    const only = [{ ...current, name: "DeepSeek Chat" }];
    expect(removePrompt(row(), current, only)).toEqual({
      text: keysStrings.removeLast("DeepSeek 官方"),
      yes: keysStrings.removeYes,
      switchTo: null,
    });
  });
});
