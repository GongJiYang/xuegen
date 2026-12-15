// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KEYS_FILE, keyEnv, keyEnvName, keyTail, readKeys, writeKeys, type KeyCipher } from "./key-store.js";

const homes: string[] = [];

function tempHome(): string {
  const home = mkdtempSync(join(tmpdir(), "xuegen-keys-"));
  homes.push(home);
  return home;
}

const xorCipher: KeyCipher = {
  available: () => true,
  encrypt: (plain) => Buffer.from([...Buffer.from(plain)].map((byte) => byte ^ 0x5a)),
  decrypt: (data) => Buffer.from([...data].map((byte) => byte ^ 0x5a)).toString("utf8"),
};

const unavailableCipher: KeyCipher = {
  available: () => false,
  encrypt: () => {
    throw new Error("unavailable");
  },
  decrypt: () => {
    throw new Error("unavailable");
  },
};

afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

describe("key-store", () => {
  it("写入再读出，键值相同，文件里没有明文密钥", () => {
    const home = tempHome();
    const keys = { deepseek: "sk-secret-0098", tavily: "tv-secret-1234" };
    writeKeys(home, xorCipher, keys);
    expect(readKeys(home, xorCipher)).toEqual(keys);
    const raw = readFileSync(join(home, KEYS_FILE)).toString("utf8");
    expect(raw).not.toContain("sk-secret-0098");
    expect(raw).not.toContain("tv-secret-1234");
  });

  it("文件权限是 0600", () => {
    const home = tempHome();
    writeKeys(home, xorCipher, { deepseek: "sk-secret-0098" });
    expect(statSync(join(home, KEYS_FILE)).mode & 0o777).toBe(0o600);
  });

  it("文件不存在或乱码时读出空对象", () => {
    const home = tempHome();
    expect(readKeys(home, xorCipher)).toEqual({});
    writeFileSync(join(home, KEYS_FILE), Buffer.from("garbage"));
    expect(readKeys(home, xorCipher)).toEqual({});
  });

  it("钥匙串不可用时读为空对象，写入抛中文错误", () => {
    const home = tempHome();
    writeFileSync(join(home, KEYS_FILE), Buffer.from("anything"));
    expect(readKeys(home, unavailableCipher)).toEqual({});
    expect(() => writeKeys(home, unavailableCipher, { deepseek: "sk-1" })).toThrow(
      "这台电脑的钥匙串不能用，密钥没有保存",
    );
  });

  it("keyEnvName 转大写并把非字母数字换成下划线", () => {
    expect(keyEnvName("deepseek")).toBe("XUEGEN_KEY_DEEPSEEK_API_KEY");
    expect(keyEnvName("my-relay.2")).toBe("XUEGEN_KEY_MY_RELAY_2_API_KEY");
    expect(keyEnvName("tavily")).toBe("XUEGEN_KEY_TAVILY_API_KEY");
  });

  it("keyEnv 把每个密钥映射成环境变量", () => {
    expect(keyEnv({ deepseek: "sk-1", tavily: "tv-2" })).toEqual({
      XUEGEN_KEY_DEEPSEEK_API_KEY: "sk-1",
      XUEGEN_KEY_TAVILY_API_KEY: "tv-2",
    });
  });

  it("keyTail 返回末四位，短密钥和空值返回空串", () => {
    expect(keyTail("sk-abcd0098")).toBe("0098");
    expect(keyTail("abcd")).toBe("");
    expect(keyTail("abc")).toBe("");
    expect(keyTail(undefined)).toBe("");
    expect(keyTail("")).toBe("");
  });
});
