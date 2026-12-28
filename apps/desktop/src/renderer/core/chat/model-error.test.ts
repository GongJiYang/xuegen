import { describe, expect, it } from "vitest";
import {
  MODEL_ERROR_SUMMARIES,
  isAborted,
  modelErrorActions,
  modelErrorKind,
  translateModelError,
  type ModelErrorKind,
} from "./model-error.js";

describe("translateModelError", () => {
  it("maps an auth failure (401 + invalid key JSON)", () => {
    const raw = '401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}';
    const result = translateModelError(raw);
    expect(result.summary).toBe(MODEL_ERROR_SUMMARIES.auth);
    expect(result.detail).toBe(raw);
  });

  it("maps a rate limit (429 / too many requests)", () => {
    expect(translateModelError("429 Too Many Requests").summary).toBe(MODEL_ERROR_SUMMARIES.rate);
    expect(translateModelError("Rate limit exceeded").summary).toBe(MODEL_ERROR_SUMMARIES.rate);
  });

  it("maps an out-of-credit failure (402 / insufficient balance)", () => {
    const raw = '402 {"message":"Insufficient Balance","type":"insufficient_quota"}';
    const result = translateModelError(raw);
    expect(result.summary).toBe(MODEL_ERROR_SUMMARIES.balance);
    expect(result.detail).toBe(raw);
    expect(translateModelError("Error: insufficient_balance").summary).toBe(MODEL_ERROR_SUMMARIES.balance);
  });

  it("does not confuse a balance failure with an auth or rate failure", () => {
    expect(translateModelError("402 Insufficient Balance").summary).not.toBe(MODEL_ERROR_SUMMARIES.auth);
    expect(translateModelError("402 Insufficient Balance").summary).not.toBe(MODEL_ERROR_SUMMARIES.rate);
  });

  it("maps a network failure", () => {
    expect(translateModelError("fetch failed").summary).toBe(MODEL_ERROR_SUMMARIES.network);
    expect(translateModelError("connect ECONNREFUSED 127.0.0.1:443").summary).toBe(MODEL_ERROR_SUMMARIES.network);
  });

  it("recognises a connection cut by a proxy or relay", () => {
    for (const raw of [
      "terminated",
      "TypeError: terminated",
      "premature close",
      "other side closed",
      "ECONNABORTED",
      "read EPIPE",
      "Connection error.",
      "Connection closed",
      "connection refused",
      "connection reset",
      "connection timeout",
    ]) {
      expect(translateModelError(raw).summary).toBe(MODEL_ERROR_SUMMARIES.network);
    }
  });

  it("falls back to a generic summary but keeps the detail", () => {
    const result = translateModelError("model returned an unexpected stop reason");
    expect(result.summary).toBe(MODEL_ERROR_SUMMARIES.generic);
    expect(result.detail).toBe("model returned an unexpected stop reason");
  });

  it("has no detail for an empty error", () => {
    expect(translateModelError("   ").detail).toBeNull();
  });

  it("treats a user stop as guidance, not a failure (no detail)", () => {
    for (const raw of ["已中止", "Request was aborted", "aborted"]) {
      expect(isAborted(raw)).toBe(true);
      expect(translateModelError(raw).summary).toBe(MODEL_ERROR_SUMMARIES.aborted);
      expect(translateModelError(raw).detail).toBeNull();
    }
  });

  it("does not mistake a real error for a stop", () => {
    expect(isAborted("模型返回错误")).toBe(false);
  });
});

describe("modelErrorKind", () => {
  it("recognises each kind in the same order as translateModelError", () => {
    const cases: [string, ModelErrorKind][] = [
      ['401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}', "auth"],
      ["429 Too Many Requests", "rate"],
      ["Rate limit exceeded", "rate"],
      ['402 {"message":"Insufficient Balance","type":"insufficient_quota"}', "balance"],
      ["Error: insufficient_balance", "balance"],
      ["fetch failed", "network"],
      ["connect ECONNREFUSED 127.0.0.1:443", "network"],
      ["terminated", "network"],
      ["ECONNABORTED", "network"],
      ["Connection error.", "network"],
      ["已中止", "aborted"],
      ["Request was aborted", "aborted"],
      ["model returned an unexpected stop reason", "generic"],
      ["   ", "generic"],
    ];
    for (const [raw, kind] of cases) expect(modelErrorKind(raw)).toBe(kind);
  });

  it("keeps ECONNABORTED as a network failure, not a manual stop", () => {
    expect(modelErrorKind("ECONNABORTED")).toBe("network");
    expect(isAborted("ECONNABORTED")).toBe(true);
  });
});

describe("modelErrorActions", () => {
  it("returns the button order for each kind", () => {
    expect(modelErrorActions("auth")).toEqual(["keys", "retry"]);
    expect(modelErrorActions("balance")).toEqual(["model", "retry"]);
    expect(modelErrorActions("rate")).toEqual(["retry", "model"]);
    expect(modelErrorActions("network")).toEqual(["retry"]);
    expect(modelErrorActions("generic")).toEqual(["retry", "model"]);
    expect(modelErrorActions("aborted")).toEqual([]);
  });
});

describe("translateModelError source names", () => {
  it("uses the source name in the summary when given", () => {
    const raw = '402 {"message":"Insufficient Balance","type":"insufficient_quota"}';
    const withSource = translateModelError(raw, "某网关").summary;
    expect(withSource).toContain("某网关");
    expect(withSource).not.toContain("DeepSeek");
    const withoutSource = translateModelError(raw).summary;
    expect(withoutSource).not.toContain("DeepSeek");
  });

  it("never tells the user to use the terminal or login", () => {
    const all = [
      ...Object.values(MODEL_ERROR_SUMMARIES),
      ...(["auth", "balance", "rate", "network", "generic"] as const).flatMap((kind) => {
        const raw =
          kind === "auth"
            ? "401 invalid x-api-key"
            : kind === "balance"
              ? "402 Insufficient Balance"
              : kind === "rate"
                ? "429 Too Many Requests"
                : kind === "network"
                  ? "fetch failed"
                  : "boom";
        return [translateModelError(raw).summary, translateModelError(raw, "某来源").summary];
      }),
    ];
    for (const summary of all) {
      expect(summary).not.toContain("终端");
      expect(summary).not.toContain("login");
    }
  });
});
