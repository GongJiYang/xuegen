// useCustomFolders：自建文件夹的增删改与拖放，存 localStorage，坏数据当空。
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { FOLDERS_KEY, useCustomFolders } from "./use-custom-folders.js";

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

function seed(folders: { id: string; name: string; files: string[] }[]): void {
  window.localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
}

function twoFolders() {
  seed([
    { id: "f1", name: "考研", files: [] },
    { id: "f2", name: "工作", files: [] },
  ]);
  const hook = renderHook(() => useCustomFolders());
  const [first, second] = hook.result.current.folders;
  if (first === undefined || second === undefined) throw new Error("folders were not loaded");
  return { ...hook, first, second };
}

describe("useCustomFolders", () => {
  it("改名", () => {
    seed([{ id: "f1", name: "考研", files: [] }]);
    const { result } = renderHook(() => useCustomFolders());
    act(() => result.current.rename("f1", "考研数学"));
    expect(result.current.folders[0]?.name).toBe("考研数学");
  });

  it("删除文件夹不留下空壳", () => {
    const { result, first } = twoFolders();
    act(() => result.current.remove(first.id));
    expect(result.current.folders.map((folder) => folder.name)).toEqual(["工作"]);
  });

  it("同一会话移到另一个自建文件夹后只在新的里", () => {
    const { result, first, second } = twoFolders();
    act(() => result.current.move("e1", first.id));
    expect(result.current.folders.find((folder) => folder.id === first.id)?.files).toEqual(["e1"]);
    act(() => result.current.move("e1", second.id));
    expect(result.current.folders.find((folder) => folder.id === first.id)?.files).toEqual([]);
    expect(result.current.folders.find((folder) => folder.id === second.id)?.files).toEqual(["e1"]);
  });

  it("move(file, null) 移出自建文件夹", () => {
    const { result, first } = twoFolders();
    act(() => result.current.move("e1", first.id));
    act(() => result.current.move("e1", null));
    expect(result.current.folders.find((folder) => folder.id === first.id)?.files).toEqual([]);
  });

  it("localStorage 里是坏数据时当空数组", () => {
    window.localStorage.setItem(FOLDERS_KEY, "{not json");
    const { result } = renderHook(() => useCustomFolders());
    expect(result.current.folders).toEqual([]);
  });
});
