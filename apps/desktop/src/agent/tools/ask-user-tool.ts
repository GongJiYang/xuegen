/**
 * `ask_user` (#196): the one way the model asks the learner to decide.
 *
 * Why it exists: the model used to ask in plain prose, so the UI could not tell
 * it was waiting for an answer. This tool carries the question and its 2–4
 * options into the protocol (`ToolCallView.ask`), and ends the turn: the model
 * waits for the learner instead of answering on their behalf.
 *
 * Who may call it: every role — asking never writes (`guard/roles.ts`), and a
 * domain session may still stop to ask.
 *
 * Pi values stay behind a dynamic import: `session.ts` applies the environment
 * isolation before Pi loads, so `Type` is fetched inside the factory.
 */

import type { AgentToolResult, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import { askFromArgs } from "../../shared/ask.js";

const DONE =
  "已把问题交给用户（界面显示成选项卡）。这一轮到此为止：不要再调用工具、不要替用户选，等用户回答后按回答继续。";

/**
 * The extension factory. Registered in `session.ts`; the guard lets every role
 * call it because it only hands a question to the learner.
 */
export function createAskUserExtension(): ExtensionFactory {
  return async (pi) => {
    const { Type } = await import("typebox");
    pi.registerTool({
      name: "ask_user",
      label: "问你一下",
      description:
        "拿不准、需要用户拍板时用：给一个问题、一句为什么（可选）、2–4 个选项（各一行说明，可标一个推荐）。界面画成选项卡，用户点选或自己写回答。一轮最多问一次；能从库里查到的不问；用户回答之前不写库。",
      parameters: Type.Object({
        question: Type.String({ description: "要问用户的一个问题" }),
        why: Type.Optional(Type.String({ description: "为什么问，一句话（可选）" })),
        options: Type.Array(
          Type.Object({
            label: Type.String({ description: "选项一行字" }),
            detail: Type.Optional(Type.String({ description: "选项的一行说明（可选）" })),
            recommended: Type.Optional(Type.Boolean({ description: "是否推荐这个选项（最多一个）" })),
          }),
          { minItems: 2, maxItems: 4 },
        ),
      }),
      async execute(_toolCallId, params): Promise<AgentToolResult<undefined>> {
        if (askFromArgs(params) === null) {
          throw new Error("ask_user 要一个问题和 2–4 个选项（每个选项有 label，最多一个 recommended）。");
        }
        return {
          content: [{ type: "text", text: DONE }],
          details: undefined,
          terminate: true,
        };
      },
    });
  };
}
