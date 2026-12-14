/**
 * Skin contract test.
 *
 * For every registered skin: load it, render each slot with the fixed samples,
 * and assert that the load does not throw and that the critical interactive roles
 * are present (buttons, a text input, a select/combobox, an alert). A new slot or
 * a missing implementation fails here, which is what keeps `bare` in sync.
 */

import { contextUsageView } from "../core/chat/context-usage.js";
import { describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { SKINS } from "./registry.js";
import { MessageRenderer } from "../core/chat/message-renderer.js";
import { strings } from "../core/strings.js";
import { toolDescriptors } from "./chicago/icons.js";
import type { ContentNode } from "../core/content/nodes.js";
import type { SkinModule } from "./contract.js";
import {
  SAMPLE_CONTROL_CARD,
  SAMPLE_CONTROL_CARD_SHELF_DONE,
  SAMPLE_PANELS,
  SAMPLE_SESSIONS,
} from "../test-fixtures/panel-samples.js";
import { SAMPLE_PLANBOOK_WEEK } from "../test-fixtures/planbook-samples.js";
import {
  SAMPLE_ASSISTANT_MESSAGE,
  SAMPLE_COURSE_INTRO,
  SAMPLE_ERROR_MESSAGE,
  SAMPLE_MODELS,
  SAMPLE_STREAMING_MESSAGE,
  SAMPLE_TOOL_ERROR,
  SAMPLE_TOOL_RUNNING,
  SAMPLE_TOOL_SUCCESS,
  SAMPLE_USER_MESSAGE,
} from "../test-fixtures/samples.js";

/** The render strategy for the Thread slot, using the real core glue. */
function renderMessage(skin: SkinModule, message: typeof SAMPLE_USER_MESSAGE, thinking = false): ReactNode {
  return (
    <MessageRenderer
      slots={skin.slots}
      content={skin.content}
      message={message}
      thinking={thinking}
      onRetry={noop}
      exerciseStatus={() => "open"}
      onExerciseOpen={noop}
    />
  );
}

const noop = (): void => undefined;
const skinChoices = SKINS.map((entry) => ({ id: entry.id, name: entry.name }));

describe.each(SKINS)("skin contract: $id", (definition) => {
  it("loads without throwing", async () => {
    const skin = await definition.load();
    expect(skin.slots).toBeTruthy();
    expect(skin.motion).toBeTruthy();
    expect(skin.content.Node).toBeTruthy();
    expect(definition.id).toBe(definition.id.toLowerCase());
    expect(definition.version.length).toBeGreaterThan(0);
  });

  it("renders every slot with the mandatory roles present", async () => {
    const skin = await definition.load();
    const {
      Shell,
      Thread,
      Exercise,
      Composer,
      ModelPicker,
      Notice,
      BoardPanel,
      NotesPanel,
      TodayPanel,
      ProgressPanel,
      ReadingPanel,
      CardsPanel,
      CalendarPanel,
      SkillsPanel,
      DayEditor,
      SlashMenu,
      CourseIntroCard,
      Planbook,
    } = skin.slots;

    render(
      <Shell
        tabs={null}
        sessionTitle={null}
        control={null}
        contextUsage={contextUsageView(null, false, () => {})}
        skins={skinChoices}
        activeSkin={definition.id}
        onSelectSkin={noop}
        bodyFont="pixel"
        onBodyFont={noop}
        bodyScale={1}
        onBodyScale={noop}
        skinOptions={{}}
        onSkinOption={noop}
        onWindowBackground={noop}
        models={SAMPLE_MODELS}
        currentModel={SAMPLE_MODELS[0] ?? null}
        onSelectModel={noop}
        thinkingLevel="medium"
        thinkingLevels={["low", "medium", "high"]}
        onSelectThinking={noop}
        onNewSession={noop}
        onOpenSessions={noop}
        sessions={SAMPLE_SESSIONS}
        agentStatus="ready"
        notices={[{ tone: "info", text: strings.chat.empty }]}
        onDismissNotice={noop}
        tools={toolDescriptors()}
        activeTool="progress"
        onOpenTool={noop}
        focusMode={false}
        onToggleFocus={noop}
        onPrompt={noop}
        panels={SAMPLE_PANELS}
        planbook={<Planbook {...SAMPLE_PLANBOOK_WEEK} />}
        chatOpen
        onToggleChat={noop}
      >
        <Thread
          termReader={null}
          header={
            <skin.slots.ControlCard
              view={SAMPLE_CONTROL_CARD}
              onAction={noop}
              onAskBrief={noop}
              busy={false}
              error={strings.control.card.afterReadFailed}
              extract={null}
              older={{ label: strings.control.card.older(38, "2026-11-05", false), onToggle: noop }}
            />
          }
          older={{ label: strings.control.card.older(38, "2026-11-05", false), onToggle: noop }}
          messages={[SAMPLE_USER_MESSAGE, SAMPLE_ASSISTANT_MESSAGE]}
          thinking={false}
          noModels={false}
          modelsReason={null}
          intro={{ card: SAMPLE_COURSE_INTRO, beforeIndex: 1 }}
          systemNotes={[{ beforeIndex: 1, text: "note" }]}
          activity={null}
          pin={null}
          renderMessage={(message, thinking) => renderMessage(skin, message, thinking)}
        />
        <Thread
          termReader={null}
          header={null}
          older={null}
          messages={[]}
          thinking={false}
          noModels
          modelsReason={strings.chat.loginHint}
          intro={null}
          systemNotes={[]}
          activity={null}
          pin={null}
          renderMessage={() => null}
        />
        <CourseIntroCard card={SAMPLE_COURSE_INTRO} />
        <Exercise
          title="检验题"
          body="当 a>0 时开口朝上？"
          nodes={[{ kind: "markdown", markdown: "当 a>0 时开口朝上？" }]}
          renderContent={(node) => <skin.content.Node node={node} />}
          index={1}
          status="open"
          onOpen={noop}
        />
        <Composer
          streaming={false}
          disabled={false}
          onSend={noop}
          onStop={() => null}
          onRetract={() => null}
          restoreDraft={null}
          onRestoreDraftTaken={noop}
          commandsOpen={false}
          commandGroups={[]}
          commands={[]}
          selectedCommand={0}
          onSelectCommand={noop}
          onRunCommand={noop}
          onCloseCommands={noop}
          onInput={noop}
          focusRequest={0}
          lessonActions={[
            { label: strings.lesson.summary, hint: strings.lesson.summaryHint, run: noop, options: [] },
            { label: strings.lesson.cards, hint: strings.lesson.cardsHint, run: noop, options: [] },
            {
              label: strings.lesson.close,
              hint: strings.lesson.closeHint,
              run: noop,
              options: [{ label: strings.lesson.closeNoWiki, run: noop }],
            },
          ]}
        />
        <ModelPicker models={SAMPLE_MODELS} current={SAMPLE_MODELS[0] ?? null} onSelect={noop} disabled={false} />
        <Notice notice={{ tone: "error", text: strings.notice.agentCrashed }} onDismiss={noop} />
        <BoardPanel empty />
        <NotesPanel empty />
        <TodayPanel {...SAMPLE_PANELS.today} />
        <ProgressPanel {...SAMPLE_PANELS.progress} tool="progress" />
        <ReadingPanel {...SAMPLE_PANELS.reading} tool="reading" />
        <CardsPanel {...SAMPLE_PANELS.cards} tool="cards" />
        <CalendarPanel {...SAMPLE_PANELS.calendar} tool="calendar" />
        <SkillsPanel {...SAMPLE_PANELS.skills} tool="skills" />
        <DayEditor date="2026-11-05" title="11月5日 周四" initialText="" savePath="2026-11-05" onSave={noop} onCancel={noop} />
        <SlashMenu groups={[]} commands={[]} selected={0} onSelect={noop} onRun={noop} />
      </Shell>,
    );

    // Interactive roles every skin must expose.
    expect(screen.getAllByRole("button").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("textbox").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("combobox").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
  });

  it("renders the 摘几句 form and the 书房 row's sub", async () => {
    const skin = await definition.load();
    const { ControlCard } = skin.slots;
    const card = strings.control.card;
    const extract = {
      slug: "epp",
      pages: "pp.10–18",
      saving: false,
      error: card.extractPageInvalid,
      onSave: noop,
      onCancel: noop,
    };
    const { container } = render(
      <ControlCard
        view={SAMPLE_CONTROL_CARD_SHELF_DONE}
        onAction={noop}
        onAskBrief={noop}
        busy={false}
        error={null}
        extract={extract}
        older={null}
      />,
    );

    const scope = within(container);

    // The page field is placed by the block just read; the 原句 field sits beside it.
    expect(scope.getByPlaceholderText(extract.pages).getAttribute("placeholder")).toBe(extract.pages);
    expect(scope.getByLabelText(card.extractPage)).toBeTruthy();
    expect(scope.getByLabelText(card.extractText)).toBeTruthy();
    expect(scope.getByRole("button", { name: card.extractSave })).toBeTruthy();
    expect(scope.getByRole("button", { name: card.extractCancel })).toBeTruthy();
    // The form's failure line is shown to the learner.
    expect(scope.getByRole("alert").textContent).toBe(card.extractPageInvalid);

    // The row's grey sub text is inside the row it belongs to.
    const sub = card.shelfDoneSub({ from: 19, to: 27 });
    const rows = [...container.querySelectorAll("li")];
    const row = rows.find((entry) => entry.textContent?.includes(sub));
    expect(row?.getAttribute("data-mark")).toBe("done");
    cleanup();
  });

  it("disables the 摘几句 buttons while the save runs", async () => {
    const skin = await definition.load();
    const { container, unmount } = render(
      <skin.slots.ControlCard
        view={SAMPLE_CONTROL_CARD_SHELF_DONE}
        onAction={noop}
        onAskBrief={noop}
        busy={false}
        error={null}
        extract={{ slug: "epp", pages: "pp.10–18", saving: true, error: null, onSave: noop, onCancel: noop }}
        older={null}
      />,
    );
    const card = strings.control.card;
    const scope = within(container);
    expect(scope.getByRole("button", { name: card.extractSave }).hasAttribute("disabled")).toBe(true);
    expect(scope.getByRole("button", { name: card.extractCancel }).hasAttribute("disabled")).toBe(true);
    unmount();
    cleanup();
  });

  it("cancels the 摘几句 form on Escape", async () => {
    const skin = await definition.load();
    const onCancel = vi.fn();
    render(
      <skin.slots.ControlCard
        view={SAMPLE_CONTROL_CARD_SHELF_DONE}
        onAction={noop}
        onAskBrief={noop}
        busy={false}
        error={null}
        extract={{ slug: "epp", pages: "pp.10–18", saving: false, error: null, onSave: noop, onCancel }}
        older={null}
      />,
    );
    const page = screen.getByLabelText(strings.control.card.extractPage);
    page.focus();
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it("saves the 摘几句 form from the 原句 field with ⌘Enter", async () => {
    if (definition.id !== "bear") return;
    const skin = await definition.load();
    const onSave = vi.fn();
    render(
      <skin.slots.ControlCard
        view={SAMPLE_CONTROL_CARD_SHELF_DONE}
        onAction={noop}
        onAskBrief={noop}
        busy={false}
        error={null}
        extract={{ slug: "epp", pages: "pp.10–18", saving: false, error: null, onSave, onCancel: noop }}
        older={null}
      />,
    );
    await userEvent.type(screen.getByLabelText(strings.control.card.extractPage), "11");
    await userEvent.type(screen.getByLabelText(strings.control.card.extractText), "逆否命题与原命题等价。");
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith("11", "逆否命题与原命题等价。");
    cleanup();
  });

  it("renders each content kind without throwing", async () => {
    const skin = await definition.load();
    const Node = skin.content.Node;
    const nodes: ContentNode[] = [
      { kind: "markdown", markdown: "text" },
      { kind: "code", language: "typescript", code: "const x = 1;" },
      { kind: "math-block", latex: "E = mc^2" },
      { kind: "table", header: ["a", "b"], rows: [["1", "2"]] },
      { kind: "callout", calloutType: "note", title: "提示", body: "内容" },
      { kind: "mermaid", code: "graph TD\n  A-->B" },
      { kind: "diagram", code: "┌──┐\n│ab│\n└──┘" },
      { kind: "article-saved", title: "一篇文章", path: "wiki/articles/x.md", words: 1200 },
      { kind: "article-saved", error: "文章信息读不出来" },
      {
        kind: "reading",
        topic: "全称肯定前件式",
        searched: "网页搜索 3 次 · arXiv 1 次",
        items: [
          {
            title: "Why Modus Ponens Is Not Enough",
            url: "https://plato.stanford.edu/entries/logic-classical/",
            site: "plato.stanford.edu",
            length: "约 25 分钟",
            why: "补课本没讲的条件句争议。",
            kind: "web",
          },
        ],
      },
      { kind: "reading", error: "{oops" },
    ];

    for (const node of nodes) {
      expect(() => render(<Node node={node} />)).not.toThrow();
      document.body.innerHTML = "";
    }
  });

  it("renders tool activity in every status and an errored message", async () => {
    const skin = await definition.load();
    const { ToolActivity } = skin.slots;
    for (const call of [SAMPLE_TOOL_RUNNING, SAMPLE_TOOL_SUCCESS, SAMPLE_TOOL_ERROR]) {
      expect(() => render(<ToolActivity call={call} />)).not.toThrow();
      document.body.innerHTML = "";
    }
    expect(() => render(renderMessage(skin, SAMPLE_ERROR_MESSAGE))).not.toThrow();
    document.body.innerHTML = "";
  });

  it("renders a streaming assistant message", async () => {
    const skin = await definition.load();
    expect(() => render(renderMessage(skin, SAMPLE_STREAMING_MESSAGE, true))).not.toThrow();
    document.body.innerHTML = "";
  });
});
