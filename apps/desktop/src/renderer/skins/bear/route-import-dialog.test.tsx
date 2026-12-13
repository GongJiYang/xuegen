import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { routeImportStrings as s } from "../../core/route-import/strings.js";
import type { RouteReviewView } from "../../core/route-import/review-view.js";
import type { RouteImport } from "../../core/route-import/use-route-import.js";
import { pathForFile } from "../../core/client.js";
import { RouteImportDialog } from "./route-import-dialog.js";

const clientMock = vi.hoisted(() => ({ pathForFile: vi.fn() }));
vi.mock("../../core/client.js", () => ({ pathForFile: clientMock.pathForFile }));

afterEach(cleanup);

beforeEach(() => {
  clientMock.pathForFile.mockReset();
  clientMock.pathForFile.mockReturnValue("/x/plan.md");
});

function api(overrides: Partial<RouteImport> = {}): RouteImport {
  return {
    phase: { step: "pick", error: null },
    busy: false,
    error: null,
    pick: vi.fn(),
    reread: vi.fn(),
    openDraft: vi.fn(),
    setShape: vi.fn(),
    keep: vi.fn(),
    accept: vi.fn(),
    drop: vi.fn(),
    reset: vi.fn(),
    askText: () => null,
    ...overrides,
  };
}

describe("RouteImportDialog", () => {
  it("pick 显示拖放区和粘贴框，粘贴为空时按钮灰", () => {
    render(<RouteImportDialog api={api()} onClose={vi.fn()} onAskControl={null} />);

    expect(screen.getByText(s.dropHere)).toBeTruthy();
    expect(screen.getByText(s.dropHint)).toBeTruthy();
    const paste = screen.getByLabelText(s.pasteLabel) as HTMLTextAreaElement;
    expect(paste.placeholder).toBe(s.pasteLabel);
    expect((screen.getByRole("button", { name: s.pasteLabel }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("填了粘贴文本后点按钮调 pick({text})", async () => {
    const fake = api();
    render(<RouteImportDialog api={fake} onClose={vi.fn()} onAskControl={null} />);

    await userEvent.type(screen.getByLabelText(s.pasteLabel), "## 周期");
    const submit = screen.getByRole("button", { name: s.pasteLabel }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    await userEvent.click(submit);

    expect(fake.pick).toHaveBeenCalledWith({ text: "## 周期" });
  });

  it("拖文件进来调 pick({path,name})", () => {
    const fake = api();
    render(<RouteImportDialog api={fake} onClose={vi.fn()} onAskControl={null} />);

    const drop = document.body.querySelector(".bear-ri-drop");
    expect(drop).not.toBeNull();
    fireEvent.drop(drop!, {
      dataTransfer: { files: [new File(["x"], "plan.md")] },
    });

    expect(pathForFile).toHaveBeenCalled();
    expect(fake.pick).toHaveBeenCalledWith({ path: "/x/plan.md", name: "plan.md" });
  });

  it("pick 带 error 时显示", () => {
    render(
      <RouteImportDialog
        api={api({ phase: { step: "pick", error: s.badType } })}
        onClose={vi.fn()}
        onAskControl={null}
      />,
    );

    expect(screen.getByRole("status").textContent).toBe(s.badType);
  });

  it("reading 显示 MD 图标、读的提示，取消调 reset", async () => {
    const fake = api({ phase: { step: "reading", name: "plan.md" } });
    render(<RouteImportDialog api={fake} onClose={vi.fn()} onAskControl={null} />);

    expect(screen.getByText("MD")).toBeTruthy();
    expect(screen.getByText("plan.md")).toBeTruthy();
    expect(screen.getByText(s.reading)).toBeTruthy();
    expect(screen.getByText(s.readingFoot)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: s.cancel }));
    expect(fake.reset).toHaveBeenCalled();
  });

  it("failed 显示 message，换个文件调 reset，没有 readingFoot", async () => {
    const fake = api({ phase: { step: "failed", name: "plan.md", message: "不是计划文件" } });
    render(<RouteImportDialog api={fake} onClose={vi.fn()} onAskControl={null} />);

    expect(screen.getByText("不是计划文件")).toBeTruthy();
    expect(screen.queryByText(s.readingFoot)).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: s.changeFile }));
    expect(fake.reset).toHaveBeenCalled();
  });

  it("有 askText 且给了 onAskControl 时，到总控里说调 onAskControl 并关闭", async () => {
    const fake = api({ askText: () => "帮我把这份计划导入成路线：/x/plan.md" });
    const onAskControl = vi.fn();
    const onClose = vi.fn();
    render(<RouteImportDialog api={fake} onClose={onClose} onAskControl={onAskControl} />);

    await userEvent.click(screen.getByRole("button", { name: s.askInChat }));
    expect(onAskControl).toHaveBeenCalledWith("帮我把这份计划导入成路线：/x/plan.md");
    expect(onClose).toHaveBeenCalled();
  });

  it("onAskControl 为 null 时没有「到总控里说」", () => {
    render(
      <RouteImportDialog
        api={api({ askText: () => "帮我把这份计划导入成路线：/x/plan.md" })}
        onClose={vi.fn()}
        onAskControl={null}
      />,
    );

    expect(screen.queryByRole("button", { name: s.askInChat })).toBeNull();
  });

  it("review 时标题换成 view.title、带副标题，没有 readingFoot", () => {
    const view: RouteReviewView = {
      title: s.reviewTitle,
      sub: s.reviewSub("计算机知识体系", "539 行"),
      kept: null,
      items: [],
      diff: [],
      notes: [],
      problems: [],
      missed: [],
      canAccept: true,
      shape: { cycleWeeks: 7, deepPerWeek: 4, recovery: null },
    };
    render(
      <RouteImportDialog
        api={api({ phase: { step: "review", slug: "computer-v19", view } })}
        onClose={vi.fn()}
        onAskControl={null}
      />,
    );

    expect(screen.getByText(view.title)).toBeTruthy();
    expect(document.body.querySelector(".bear-ri-sub")!.textContent).toBe(view.sub);
    expect(screen.queryByText(s.readingFoot)).toBeNull();
  });

  it("打开时焦点不落在「关闭」上", () => {
    render(<RouteImportDialog api={api()} onClose={vi.fn()} onAskControl={null} />);

    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: s.close }));
  });
});
