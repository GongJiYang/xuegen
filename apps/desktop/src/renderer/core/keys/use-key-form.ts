import { useState } from "react";
import type {
  ProbeResult,
  SourceDraft,
  SourceKind,
  SourceRow,
} from "@shared/model-sources.js";
import { data } from "../client.js";
import { presetOf } from "./view.js";

export interface KeyFormState {
  kind: SourceKind;
  name: string;
  baseUrl: string;
  apiKey: string;
  editing: boolean;
  probe: ProbeResult | null;
  probing: boolean;
  options: string[];
  checked: Set<string>;
  manual: string;
  canSave: boolean;
  setKind(kind: SourceKind): void;
  setName(v: string): void;
  setBaseUrl(v: string): void;
  setApiKey(v: string): void;
  setManual(v: string): void;
  addManual(): void;
  toggle(id: string): void;
  test(): Promise<void>;
  draft(): SourceDraft;
}

export function useKeyForm(row: SourceRow | null): KeyFormState {
  const initialPreset = presetOf(row === null ? "deepseek" : row.kind);
  const [kind, setKindState] = useState<SourceKind>(row === null ? "deepseek" : row.kind);
  const [name, setName] = useState(row === null ? initialPreset.label : row.name);
  const [baseUrl, setBaseUrl] = useState(row === null ? initialPreset.baseUrl : row.baseUrl);
  const [apiKey, setApiKey] = useState("");
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [probing, setProbing] = useState(false);
  const [options, setOptions] = useState<string[]>(row === null ? [] : row.models.map((model) => model.id));
  const [checked, setChecked] = useState<Set<string>>(
    new Set(row === null ? [] : row.models.map((model) => model.id)),
  );
  const [manual, setManual] = useState("");
  const editing = row !== null;

  const setKind = (next: SourceKind): void => {
    const oldPreset = presetOf(kind);
    const newPreset = presetOf(next);
    setKindState(next);
    if (name === oldPreset.label || name === "") setName(newPreset.label);
    if (baseUrl === oldPreset.baseUrl || baseUrl === "") setBaseUrl(newPreset.baseUrl);
    setProbe(null);
  };

  const addManual = (): void => {
    const id = manual.trim();
    if (id !== "") {
      if (!options.includes(id)) setOptions([...options, id]);
      if (!checked.has(id)) setChecked(new Set(checked).add(id));
    }
    setManual("");
  };

  const toggle = (id: string): void => {
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const test = async (): Promise<void> => {
    setProbing(true);
    const result = await data({
      kind: "keys.test",
      ...(editing && row !== null ? { id: row.id } : {}),
      source: {
        kind,
        baseUrl: baseUrl.trim(),
        ...(apiKey.trim() !== "" ? { apiKey: apiKey.trim() } : {}),
      },
    });
    if (result.ok) {
      setProbe(result.data);
      const nextOptions = [
        ...options,
        ...result.data.models.filter((id) => !options.includes(id)),
      ];
      setOptions(nextOptions);
      if (!editing && checked.size === 0 && nextOptions[0] !== undefined) {
        setChecked(new Set([nextOptions[0]]));
      }
    } else {
      setProbe({ state: "error", models: [] });
    }
    setProbing(false);
  };

  const canSave =
    name.trim() !== "" &&
    baseUrl.trim() !== "" &&
    (editing || apiKey.trim() !== "") &&
    checked.size > 0;

  const draft = (): SourceDraft => {
    const names = new Map<string, string | undefined>();
    if (row !== null) {
      for (const model of row.models) names.set(model.id, model.name);
    }
    return {
      ...(editing && row !== null ? { id: row.id } : {}),
      name: name.trim(),
      kind,
      baseUrl: baseUrl.trim(),
      ...(apiKey.trim() !== "" ? { apiKey: apiKey.trim() } : {}),
      models: options
        .filter((id) => checked.has(id))
        .map((id) => {
          const modelName = names.get(id);
          return { id, ...(modelName !== undefined && modelName !== "" ? { name: modelName } : {}) };
        }),
    };
  };

  return {
    kind,
    name,
    baseUrl,
    apiKey,
    editing,
    probe,
    probing,
    options,
    checked,
    manual,
    canSave,
    setKind,
    setName,
    setBaseUrl,
    setApiKey,
    setManual,
    addManual,
    toggle,
    test,
    draft,
  };
}
