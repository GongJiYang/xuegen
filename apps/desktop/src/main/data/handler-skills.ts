import type { DataRequest, DataResponse } from "../../shared/data-protocol.js";
import { assertNever, normalizeDesktopSettings } from "../../shared/protocol.js";
import { readSettings, writeSettings } from "../settings.js";
import {
  SkillError,
  discardSkill,
  fetchSkill,
  listSkills,
  promotePendingSkill,
  reviewSkill,
} from "./skills.js";

export type SkillsRequest = Extract<
  DataRequest,
  { kind: "skills.list" | "skills.setEnabled" | "skills.fetch" | "skills.review" | "skills.discard" }
>;

export async function skillsRequest(request: SkillsRequest): Promise<DataResponse> {
  switch (request.kind) {
    case "skills.list":
      return { ok: true, data: listSkills(readSettings().disabledSkills) };
    case "skills.setEnabled":
      return handleSetEnabled(request.name, request.enabled);
    case "skills.fetch":
      return handleFetch(request.url);
    case "skills.review":
      return guarded(() => reviewSkill(request.name));
    case "skills.discard":
      return guarded(() => {
        discardSkill(request.name);
        return { name: request.name };
      });
    default:
      return assertNever(request);
  }
}

async function handleSetEnabled(name: string, enabled: boolean): Promise<DataResponse> {
  try {
    if (enabled) promotePendingSkill(name);
    const current = readSettings();
    const disabled = new Set(current.disabledSkills);
    if (enabled) disabled.delete(name);
    else disabled.add(name);
    const next = writeSettings({ disabledSkills: [...disabled] });
    return { ok: true, data: normalizeDesktopSettings(next) };
  } catch (error) {
    return failureOf(error);
  }
}

async function handleFetch(url: string): Promise<DataResponse> {
  try {
    return { ok: true, data: await fetchSkill(url) };
  } catch (error) {
    return failureOf(error);
  }
}

function guarded(run: () => unknown): DataResponse {
  try {
    return { ok: true, data: run() };
  } catch (error) {
    return failureOf(error);
  }
}

function failureOf(error: unknown): DataResponse {
  if (error instanceof SkillError) return { ok: false, code: error.code, error: error.message };
  return { ok: false, code: "unknown", error: error instanceof Error ? error.message : String(error) };
}
