// @vitest-environment node
import { describe, expect, it } from "vitest";
import { routineCall } from "./routine.js";

describe("routineCall", () => {
  const vault = "/vault";
  const SCRIPT = "routine/routine.mjs";
  const tail = ["--date", "2026-12-05", "--json"];

  it("list asks for one day's state", () => {
    expect(routineCall(vault, { kind: "routine.list", date: "2026-12-05" })).toEqual({
      script: SCRIPT,
      args: ["list", vault, "--date", "2026-12-05", "--json"],
    });
  });

  it("add includes the weekday digits, or omits them for every day", () => {
    expect(
      routineCall(vault, { kind: "routine.edit", op: "add", name: "背单词", date: "2026-12-05", days: [1, 3, 5] }),
    ).toEqual({
      script: SCRIPT,
      args: ["add", vault, "--name", "背单词", "--days", "135", ...tail],
    });
    expect(
      routineCall(vault, { kind: "routine.edit", op: "add", name: "背单词", date: "2026-12-05" }),
    ).toEqual({ script: SCRIPT, args: ["add", vault, "--name", "背单词", ...tail] });
  });

  it("rename carries the new name", () => {
    expect(
      routineCall(vault, {
        kind: "routine.edit",
        op: "rename",
        name: "背单词",
        to: "背单词 30 个",
        date: "2026-12-05",
      }),
    ).toEqual({
      script: SCRIPT,
      args: ["rename", vault, "--name", "背单词", "--to", "背单词 30 个", ...tail],
    });
  });

  it("days sets the weekday digits", () => {
    expect(
      routineCall(vault, { kind: "routine.edit", op: "days", name: "锻炼", date: "2026-12-05", days: [1, 3, 5] }),
    ).toEqual({
      script: SCRIPT,
      args: ["days", vault, "--name", "锻炼", "--set", "135", ...tail],
    });
  });

  it("move carries a zero-based index", () => {
    expect(
      routineCall(vault, { kind: "routine.edit", op: "move", name: "锻炼", date: "2026-12-05", index: 2 }),
    ).toEqual({ script: SCRIPT, args: ["move", vault, "--name", "锻炼", "--to", "2", ...tail] });
  });

  it("remove drops the item", () => {
    expect(
      routineCall(vault, { kind: "routine.edit", op: "remove", name: "锻炼", date: "2026-12-05" }),
    ).toEqual({ script: SCRIPT, args: ["remove", vault, "--name", "锻炼", ...tail] });
  });

  it("check and uncheck use the op as the command", () => {
    expect(
      routineCall(vault, { kind: "routine.edit", op: "check", name: "锻炼", date: "2026-12-05" }),
    ).toEqual({ script: SCRIPT, args: ["check", vault, "--name", "锻炼", ...tail] });
    expect(
      routineCall(vault, { kind: "routine.edit", op: "uncheck", name: "锻炼", date: "2026-12-05" }),
    ).toEqual({ script: SCRIPT, args: ["uncheck", vault, "--name", "锻炼", ...tail] });
  });
});
