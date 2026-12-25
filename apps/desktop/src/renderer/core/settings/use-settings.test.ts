import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { DEFAULT_DESKTOP_SETTINGS } from "@shared/protocol.js";
import { useSettings } from "./use-settings.js";
import * as client from "../client.js";

describe("useSettings", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads settings from the client and normalizes them", async () => {
    vi.spyOn(client, "getSettings").mockResolvedValue({
      skin: "chicago",
      bodyFont: "pixel",
      bodyScale: 1.5,
      skinOptions: { chicago: { palette: "amber" } },
      windowBackground: "#17130e",
      disabledSkills: [],
      courseSessions: {},
      bookSessions: {},
      bookShorts: {},
      courseStartedOn: {},
      courseLessonSessions: {},
      controlSessions: {},
      controlBriefOn: {},
      showStudied: true,
      learning: {},
    });
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.settings).toEqual({
      skin: "chicago",
      bodyFont: "pixel",
      bodyScale: 1.5,
      skinOptions: { chicago: { palette: "amber" } },
      windowBackground: "#17130e",
      disabledSkills: [],
      courseSessions: {},
      bookSessions: {},
      bookShorts: {},
      courseStartedOn: {},
      courseLessonSessions: {},
      controlSessions: {},
      controlBriefOn: {},
      showStudied: true,
      learning: {},
    });
  });

  it("falls back to defaults when the client rejects", async () => {
    vi.spyOn(client, "getSettings").mockRejectedValue(new Error("no bridge"));
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.settings).toEqual(DEFAULT_DESKTOP_SETTINGS);
  });

  it("updates optimistically and persists through the client", async () => {
    vi.spyOn(client, "getSettings").mockResolvedValue({ ...DEFAULT_DESKTOP_SETTINGS });
    const setSettings = vi
      .spyOn(client, "setSettings")
      .mockResolvedValue({ ...DEFAULT_DESKTOP_SETTINGS, skin: "chicago" });
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.update({ skin: "chicago" }));
    expect(result.current.settings.skin).toBe("chicago");
    expect(setSettings).toHaveBeenCalledWith({ skin: "chicago" });
  });

  it("clamps an out-of-range bodyScale on update", async () => {
    vi.spyOn(client, "getSettings").mockResolvedValue({ ...DEFAULT_DESKTOP_SETTINGS });
    vi.spyOn(client, "setSettings").mockResolvedValue({ ...DEFAULT_DESKTOP_SETTINGS, bodyScale: 2 });
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.update({ bodyScale: 99 }));
    expect(result.current.settings.bodyScale).toBe(2);
  });

  it("computes a functional update from the latest state and sends only its patch", async () => {
    vi.spyOn(client, "getSettings").mockResolvedValue({
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { a: "/sessions/a.jsonl" },
    });
    const setSettings = vi.spyOn(client, "setSettings").mockImplementation(async (patch) => ({
      ...DEFAULT_DESKTOP_SETTINGS,
      ...patch,
    }));
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => {
      result.current.update((current) => ({
        courseSessions: { ...current.courseSessions, b: "/sessions/b.jsonl" },
      }));
      result.current.update((current) => ({
        courseSessions: { ...current.courseSessions, c: "/sessions/c.jsonl" },
      }));
    });

    expect(setSettings).toHaveBeenNthCalledWith(1, {
      courseSessions: { a: "/sessions/a.jsonl", b: "/sessions/b.jsonl" },
    });
    expect(setSettings).toHaveBeenNthCalledWith(2, {
      courseSessions: { a: "/sessions/a.jsonl", b: "/sessions/b.jsonl", c: "/sessions/c.jsonl" },
    });
    expect(result.current.settings.courseSessions).toEqual({
      a: "/sessions/a.jsonl",
      b: "/sessions/b.jsonl",
      c: "/sessions/c.jsonl",
    });
  });

  it("ignores an older save response that resolves after a newer one", async () => {
    vi.spyOn(client, "getSettings").mockResolvedValue({ ...DEFAULT_DESKTOP_SETTINGS });
    let resolveFirst: (value: typeof DEFAULT_DESKTOP_SETTINGS) => void = () => undefined;
    let resolveSecond: (value: typeof DEFAULT_DESKTOP_SETTINGS) => void = () => undefined;
    vi.spyOn(client, "setSettings")
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
      .mockReturnValueOnce(new Promise((resolve) => { resolveSecond = resolve; }));
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => {
      result.current.update((current) => ({ ...current, courseSessions: { a: "/sessions/1.jsonl" } }));
      result.current.update((current) => ({ ...current, courseSessions: { a: "/sessions/2.jsonl" } }));
    });
    await act(async () => {
      resolveSecond({ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { a: "/sessions/2.jsonl" } });
      await Promise.resolve();
      resolveFirst({ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { a: "/sessions/1.jsonl" } });
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.settings.courseSessions).toEqual({ a: "/sessions/2.jsonl" }));
  });
});
