import { describe, expect, it, vi } from "vitest";
import { applyKeyEnv, reloadModelRuntimes } from "./keys-env.js";
import { secretEnvNames } from "./secret-env.js";

describe("applyKeyEnv：把主进程给的密钥写进 agent 的环境变量", () => {
  it("删掉不在新 env 里的旧密钥，写入新的，忽略不是密钥的变量", () => {
    const target: Record<string, string | undefined> = {
      PATH: "/bin",
      XUEGEN_KEY_OLD_API_KEY: "o",
      XUEGEN_KEY_A_API_KEY: "1",
    };
    applyKeyEnv(
      { XUEGEN_KEY_A_API_KEY: "2", XUEGEN_KEY_B_API_KEY: "3", EVIL: "x" },
      target,
    );
    expect(target).toEqual({
      PATH: "/bin",
      XUEGEN_KEY_A_API_KEY: "2",
      XUEGEN_KEY_B_API_KEY: "3",
    });
  });

  it("env 为空时删掉所有密钥变量，普通变量保留", () => {
    const target: Record<string, string | undefined> = {
      PATH: "/bin",
      HOME: "/home/u",
      XUEGEN_KEY_A_API_KEY: "1",
      XUEGEN_KEY_B_API_KEY: "2",
    };
    applyKeyEnv({}, target);
    expect(target).toEqual({ PATH: "/bin", HOME: "/home/u" });
  });

  it("写进假 env 后，名字出现在 secretEnvNames 里（bash 里会被 unset）", () => {
    const target: Record<string, string | undefined> = { PATH: "/bin" };
    applyKeyEnv({ XUEGEN_KEY_A_API_KEY: "2", XUEGEN_KEY_B_API_KEY: "3" }, target);
    expect(secretEnvNames(target)).toContain("XUEGEN_KEY_B_API_KEY");
  });
});

describe("reloadModelRuntimes：逐个重读 models.json，某个失败不影响其余", () => {
  it("调用每个 runtime 且参数是 allowNetwork: false，第二个抛错也不影响第一、三个", async () => {
    const calls: Array<{ name: string; options: { allowNetwork: boolean } }> = [];
    const make = (name: string, fail = false) => ({
      refresh: vi.fn(async (options: { allowNetwork: boolean }) => {
        calls.push({ name, options });
        if (fail) throw new Error("boom");
        return {};
      }),
    });
    const first = make("first");
    const second = make("second", true);
    const third = make("third");
    await expect(reloadModelRuntimes([first, second, third])).resolves.toBeUndefined();
    expect(calls).toEqual([
      { name: "first", options: { allowNetwork: false } },
      { name: "second", options: { allowNetwork: false } },
      { name: "third", options: { allowNetwork: false } },
    ]);
  });
});
