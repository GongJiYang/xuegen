import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ProbeResult } from "@shared/model-sources.js";
import { keysStrings } from "../../core/keys/strings.js";
import { KeysForm } from "./keys-form.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../../core/client.js", () => ({ data: clientMock.data }));

const ok = (data: ProbeResult) => Promise.resolve({ ok: true, data });

beforeEach(() => {
  cleanup();
  clientMock.data.mockReset();
});

describe("KeysForm", () => {
  it("新建时选 DeepSeek 预设，切到本机网关会换地址", async () => {
    render(<KeysForm row={null} onSave={vi.fn(async () => true)} onCancel={vi.fn()} />);
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    const deepseek = screen.getByRole("radio", { name: "DeepSeek 官方" });
    expect(deepseek.getAttribute("aria-checked")).toBe("true");
    const name = screen.getByLabelText(keysStrings.formName) as HTMLInputElement;
    const url = screen.getByLabelText(keysStrings.formUrl) as HTMLInputElement;
    const key = screen.getByLabelText(keysStrings.formKey) as HTMLInputElement;
    expect(name.value).toBe("DeepSeek 官方");
    expect(url.value).toBe("https://api.deepseek.com/v1");
    expect(key.type).toBe("password");
    await userEvent.click(screen.getByRole("radio", { name: "本机网关" }));
    expect(url.value).toBe("http://127.0.0.1:7864/v1");
  });

  it("测一下后列出模型、默认勾第一个，保存发出 draft 和 probe", async () => {
    clientMock.data.mockResolvedValue(
      ok({ state: "ok", ms: 800, models: ["m1", "m2"] }),
    );
    const onSave = vi.fn(async () => true);
    render(<KeysForm row={null} onSave={onSave} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(keysStrings.formKey), "sk-test");
    await userEvent.click(screen.getByRole("button", { name: keysStrings.test }));
    expect(await screen.findByText("能用 · 0.8 秒 · 找到 2 个模型")).toBeTruthy();
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "keys.test",
      source: {
        kind: "deepseek",
        baseUrl: "https://api.deepseek.com/v1",
        apiKey: "sk-test",
      },
    });
    const m1 = screen.getByRole("checkbox", { name: "m1" }) as HTMLInputElement;
    const m2 = screen.getByRole("checkbox", { name: "m2" }) as HTMLInputElement;
    expect(m1.checked).toBe(true);
    expect(m2.checked).toBe(false);
    const save = screen.getByRole("button", { name: keysStrings.save });
    expect(save.hasAttribute("disabled")).toBe(false);
    await userEvent.click(save);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(
      {
        name: "DeepSeek 官方",
        kind: "deepseek",
        baseUrl: "https://api.deepseek.com/v1",
        apiKey: "sk-test",
        models: [{ id: "m1" }],
      },
      { state: "ok", ms: 800, models: ["m1", "m2"] },
    );
  });

  it("测出 401 时显示密钥不对，tone 是 bad", async () => {
    clientMock.data.mockResolvedValue(ok({ state: "auth", models: [] }));
    render(<KeysForm row={null} onSave={vi.fn(async () => true)} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(keysStrings.formKey), "sk-bad");
    await userEvent.click(screen.getByRole("button", { name: keysStrings.test }));
    const line = await screen.findByText("密钥不对");
    expect(line.getAttribute("data-tone")).toBe("bad");
  });

  it("手填模型名回车后出现并勾上", async () => {
    clientMock.data.mockResolvedValue(ok({ state: "ok", models: [] }));
    render(<KeysForm row={null} onSave={vi.fn(async () => true)} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(keysStrings.formKey), "sk-test");
    await userEvent.click(screen.getByRole("button", { name: keysStrings.test }));
    const manual = await screen.findByPlaceholderText(keysStrings.manualPlaceholder);
    await userEvent.type(manual, "x1{Enter}");
    const box = screen.getByRole("checkbox", { name: "x1" }) as HTMLInputElement;
    expect(box.checked).toBe(true);
  });

  it("新建没填密钥时保存按钮不可点", () => {
    render(<KeysForm row={null} onSave={vi.fn(async () => true)} onCancel={vi.fn()} />);
    const save = screen.getByRole("button", { name: keysStrings.save });
    expect(save.hasAttribute("disabled")).toBe(true);
  });
});
