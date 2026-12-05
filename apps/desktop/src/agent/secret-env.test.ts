import { describe, expect, it } from "vitest";
import { secretEnvNames, withoutSecrets } from "./secret-env.js";

describe("secretEnvNames：找出名字像凭据且值非空的环境变量", () => {
  it("返回 API_KEY / TOKEN 等名字，忽略普通变量和空值，按字母排序", () => {
    expect(
      secretEnvNames({
        DEEPSEEK_API_KEY: "sk",
        GITHUB_TOKEN: "x",
        PATH: "/bin",
        EMPTY_API_KEY: "",
      }),
    ).toEqual(["DEEPSEEK_API_KEY", "GITHUB_TOKEN"]);
  });

  it("覆盖 SECRET、PASSWORD、ACCESS_KEY 后缀，大小写不敏感", () => {
    expect(
      secretEnvNames({
        "lower_token": "x",
        AWS_SECRET_ACCESS_KEY: "y",
        DB_PASSWORD: "z",
        PI_SECRET_KEY: "w",
        SECRETS_COUNT: "nope",
      }),
    ).toEqual(["AWS_SECRET_ACCESS_KEY", "DB_PASSWORD", "PI_SECRET_KEY", "lower_token"].sort());
  });
});

describe("withoutSecrets：在命令前 unset 这些变量", () => {
  it("给一组变量名时前置 unset 语句", () => {
    expect(withoutSecrets("env", ["A_API_KEY"])).toBe("unset A_API_KEY; env");
  });

  it("名单为空时原样返回命令", () => {
    expect(withoutSecrets("env", [])).toBe("env");
  });

  it("丢掉不合法的变量名；全不合法时原样返回（不会留下空的 unset）", () => {
    expect(withoutSecrets("env", ["BAD-NAME", "A_API_KEY"])).toBe("unset A_API_KEY; env");
    expect(withoutSecrets("env", ["BAD-NAME", "1ABC"])).toBe("env");
  });
});
