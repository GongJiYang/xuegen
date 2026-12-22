import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CandidateRow, RouteFillView } from "../../core/route-import/fill-view.js";
import { routeImportStrings as s } from "../../core/route-import/strings.js";
import type { RouteFill } from "../../core/route-import/use-route-fill.js";
import { RouteFillDialog } from "./route-fill-dialog.js";

afterEach(cleanup);

const ROWS: CandidateRow[] = [
  {
    key: "algo",
    title: "算法 4th",
    tag: s.tagShelfToc(40),
    shelf: "algo",
    ref: null,
    registered: true,
    selected: true,
  },
  {
    key: "ds",
    title: "数据结构",
    tag: s.tagFile,
    shelf: null,
    ref: "ds.pdf",
    registered: false,
    selected: false,
  },
];

const VIEW: RouteFillView = {
  title: s.fillTitle,
  sub: s.fillSub(3, 1),
  order: ["数据结构与算法", "算法导论", "离散数学"],
  groups: [
    {
      key: "C2-main",
      label: s.groupMain("C2"),
      items: [
        { subject: "数据结构与算法", filled: true, status: "算法 4th" },
        { subject: "算法导论", filled: false, status: s.todo },
      ],
    },
    {
      key: "C3-main",
      label: s.groupMain("C3"),
      items: [{ subject: "离散数学", filled: false, status: s.todo }],
    },
  ],
  kept: { label: s.groupKept("C1"), subjects: "线性代数", materials: "Strang · 线性代数" },
  detail: {
    subject: "数据结构与算法",
    role: s.roleMain("C2"),
    material: {
      subject: "数据结构与算法",
      title: "算法 4th",
      shelf: "algo",
      ref: null,
      practice: "book",
      lessons: 40,
      weeks: 12,
      cycle: "C2",
    },
    estimate: s.estimateLessons(40, 12, "C2"),
    hasPrev: false,
    hasNext: true,
  },
  filled: 1,
  total: 3,
  canWrite: true,
  writeLabel: s.write(1),
};

const BOOKS = [
  { slug: "shelf-algo", title: "算法书" },
  { slug: "shelf-ds", title: "数据结构书" },
];

function api(overrides: Partial<RouteFill> = {}): RouteFill {
  return {
    phase: { step: "open", view: VIEW, candidates: { rows: ROWS, empty: null } },
    busy: false,
    error: null,
    open: vi.fn(),
    select: vi.fn(),
    next: vi.fn(),
    prev: vi.fn(),
    choose: vi.fn(),
    setPractice: vi.fn(),
    practice: "book",
    write: vi.fn(),
    close: vi.fn(),
    shelfBooks: vi.fn(async () => BOOKS),
    ...overrides,
  };
}

function openApi(overrides: Partial<RouteFill> = {}, view: RouteFillView = VIEW): RouteFill {
  return api({ phase: { step: "open", view, candidates: { rows: ROWS, empty: null } }, ...overrides });
}

describe("RouteFillDialog 三种状态", () => {
  it("loading 显示「在准备草稿…」和关闭", () => {
    render(<RouteFillDialog api={api({ phase: { step: "loading" } })} onClose={vi.fn()} onAskControl={null} />);

    expect(screen.getByRole("status").textContent).toContain(s.preparing);
    expect(screen.getByRole("button", { name: s.close })).toBeTruthy();
  });

  it("failed 显示错误文字", () => {
    const message = s.failed("没登记");
    render(<RouteFillDialog api={api({ phase: { step: "failed", message } })} onClose={vi.fn()} onAskControl={null} />);

    expect(screen.getByRole("status").textContent).toBe(message);
  });

  it("written 显示结果行，脚里只有「好了」并调 onClose", async () => {
    const onClose = vi.fn();
    const line = s.written(2);
    render(<RouteFillDialog api={api({ phase: { step: "written", line } })} onClose={onClose} onAskControl={null} />);

    expect(screen.getByRole("status").textContent).toBe(line);
    const foot = document.body.querySelector(".bear-ri-foot") as HTMLElement;
    const buttons = foot.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.textContent).toBe(s.done);

    await userEvent.click(screen.getByRole("button", { name: s.done }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("RouteFillDialog 填资料", () => {
  it("左栏按组列门，当前门 aria-current，已填门 data-filled，kept 块在最后", () => {
    render(<RouteFillDialog api={openApi()} onClose={vi.fn()} onAskControl={null} />);

    const nav = screen.getByRole("navigation", { name: s.fillTitle });
    expect(nav).toBeTruthy();
    expect(screen.getByText(VIEW.groups[0]!.label)).toBeTruthy();
    expect(screen.getByText(VIEW.groups[1]!.label)).toBeTruthy();

    const current = within(nav).getByText("数据结构与算法").closest("button") as HTMLButtonElement;
    expect(current.getAttribute("aria-current")).toBe("true");
    const other = within(nav).getByText("算法导论").closest("button") as HTMLButtonElement;
    expect(other.getAttribute("aria-current")).toBeNull();

    const filled = nav.querySelectorAll("small[data-filled]");
    expect(filled).toHaveLength(1);
    expect(filled[0]!.textContent).toBe("算法 4th");

    expect(screen.getByText(VIEW.kept!.label)).toBeTruthy();
    expect(screen.getByText(VIEW.kept!.subjects)).toBeTruthy();
    expect(screen.getByText(VIEW.kept!.materials)).toBeTruthy();
  });

  it("点左栏另一门调 select", async () => {
    const fake = openApi();
    render(<RouteFillDialog api={fake} onClose={vi.fn()} onAskControl={null} />);

    await userEvent.click(screen.getByText("离散数学"));
    expect(fake.select).toHaveBeenCalledWith("离散数学");
  });

  it("右栏显示门、角色、估算", () => {
    render(<RouteFillDialog api={openApi()} onClose={vi.fn()} onAskControl={null} />);

    expect(screen.getByRole("heading", { name: "数据结构与算法" })).toBeTruthy();
    expect(screen.getByText(VIEW.detail!.role)).toBeTruthy();
    expect(screen.getByText(s.estimateTitle)).toBeTruthy();
    expect(screen.getByText(VIEW.detail!.estimate)).toBeTruthy();
  });

  it("候选行：selected 那行 aria-pressed=true，点另一行调 choose 带参数", async () => {
    const fake = openApi();
    render(<RouteFillDialog api={fake} onClose={vi.fn()} onAskControl={null} />);
    const form = within(document.body.querySelector(".bear-rf-form") as HTMLElement);

    const picked = form.getByRole("button", { name: /算法 4th/ });
    expect(picked.classList.contains("bear-card--pick")).toBe(true);
    expect(picked.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(s.tagShelfToc(40))).toBeTruthy();
    expect(screen.getByText(s.tagFile)).toBeTruthy();

    const other = form.getByRole("button", { name: /数据结构/ });
    expect(other.classList.contains("bear-card--pick")).toBe(true);
    expect(other.getAttribute("aria-pressed")).toBe("false");

    await userEvent.click(other);
    expect(fake.choose).toHaveBeenCalledWith({ title: "数据结构", shelf: null, ref: "ds.pdf" });
  });

  it("候选三种状态：loading / 错误 / 空", () => {
    const { unmount } = render(
      <RouteFillDialog
        api={api({ phase: { step: "open", view: VIEW, candidates: "loading" } })}
        onClose={vi.fn()}
        onAskControl={null}
      />,
    );
    expect(screen.getByText(s.preparing)).toBeTruthy();
    unmount();

    const error = s.failed("书房没读到");
    const second = render(
      <RouteFillDialog
        api={api({ phase: { step: "open", view: VIEW, candidates: { error } } })}
        onClose={vi.fn()}
        onAskControl={null}
      />,
    );
    expect(screen.getByText(error)).toBeTruthy();
    second.unmount();

    render(
      <RouteFillDialog
        api={api({ phase: { step: "open", view: VIEW, candidates: { rows: [], empty: s.materialsNone } } })}
        onClose={vi.fn()}
        onAskControl={null}
      />,
    );
    expect(screen.getByText(s.materialsNone)).toBeTruthy();
  });

  it("从书房选：调 shelfBooks，列出书，点一本调 choose 并收起", async () => {
    const fake = openApi();
    render(<RouteFillDialog api={fake} onClose={vi.fn()} onAskControl={null} />);

    await userEvent.click(screen.getByRole("button", { name: s.pickShelf }));
    expect(fake.shelfBooks).toHaveBeenCalled();

    const book = await screen.findByRole("button", { name: /数据结构书/ });
    expect(book.getAttribute("aria-pressed")).toBe("false");

    await userEvent.click(book);
    expect(fake.choose).toHaveBeenCalledWith({ title: "数据结构书", shelf: "shelf-ds", ref: null });
    expect(screen.queryByRole("button", { name: /数据结构书/ })).toBeNull();
  });

  it("上传 PDF 调 onAskControl(uploadPrompt) 并 onClose", async () => {
    const onAskControl = vi.fn();
    const onClose = vi.fn();
    render(<RouteFillDialog api={openApi()} onClose={onClose} onAskControl={onAskControl} />);

    await userEvent.click(screen.getByRole("button", { name: s.uploadPdf }));
    expect(onAskControl).toHaveBeenCalledWith(s.uploadPrompt("数据结构与算法"));
    expect(onClose).toHaveBeenCalled();
  });

  it("onAskControl 为 null 时没有上传按钮", () => {
    render(<RouteFillDialog api={openApi()} onClose={vi.fn()} onAskControl={null} />);

    expect(screen.queryByRole("button", { name: s.uploadPdf })).toBeNull();
    expect(screen.getByRole("button", { name: s.pickShelf })).toBeTruthy();
  });

  it("练习四个选项，当前练习 aria-checked，点题单调 setPractice", async () => {
    const fake = openApi();
    render(<RouteFillDialog api={fake} onClose={vi.fn()} onAskControl={null} />);

    const group = screen.getByRole("radiogroup", { name: s.practiceTitle });
    const radios = group.querySelectorAll('[role="radio"]');
    expect(radios).toHaveLength(4);
    expect(screen.getByRole("radio", { name: s.practiceBook }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: s.practiceList }).getAttribute("aria-checked")).toBe("false");

    await userEvent.click(screen.getByRole("radio", { name: s.practiceList }));
    expect(fake.setPractice).toHaveBeenCalledWith("list");
  });

  it("跳过 / 上一门 / 下一门按 hasNext、hasPrev 灰，点了调 next / prev", async () => {
    const fake = openApi();
    render(<RouteFillDialog api={fake} onClose={vi.fn()} onAskControl={null} />);

    expect((screen.getByRole("button", { name: s.prev }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: s.next }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: s.skip }) as HTMLButtonElement).disabled).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: s.next }));
    expect(fake.next).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: s.skip }));
    expect(fake.next).toHaveBeenCalledTimes(2);
  });

  it("最后一门时下一门和跳过都灰", () => {
    const view: RouteFillView = {
      ...VIEW,
      detail: { ...VIEW.detail!, hasPrev: true, hasNext: false },
    };
    render(<RouteFillDialog api={openApi({}, view)} onClose={vi.fn()} onAskControl={null} />);

    expect((screen.getByRole("button", { name: s.prev }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: s.next }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: s.skip }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("写进计划按 canWrite 灰，点了调 write", async () => {
    const fake = openApi();
    const { unmount } = render(<RouteFillDialog api={fake} onClose={vi.fn()} onAskControl={null} />);
    const write = screen.getByRole("button", { name: VIEW.writeLabel }) as HTMLButtonElement;
    expect(write.disabled).toBe(false);
    await userEvent.click(write);
    expect(fake.write).toHaveBeenCalled();
    unmount();

    const view: RouteFillView = { ...VIEW, canWrite: false, writeLabel: s.write(0) };
    render(<RouteFillDialog api={openApi({}, view)} onClose={vi.fn()} onAskControl={null} />);
    expect((screen.getByRole("button", { name: view.writeLabel }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("busy 时候选和写进计划都灰", () => {
    render(<RouteFillDialog api={openApi({ busy: true })} onClose={vi.fn()} onAskControl={null} />);
    const form = within(document.body.querySelector(".bear-rf-form") as HTMLElement);

    expect((form.getByRole("button", { name: /算法 4th/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: VIEW.writeLabel }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: s.next }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("error 显示在右栏", () => {
    const error = s.failed("存不下");
    render(<RouteFillDialog api={openApi({ error })} onClose={vi.fn()} onAskControl={null} />);

    expect(screen.getByText(error)).toBeTruthy();
  });

  it("detail 为 null 时右栏空，导航还在", () => {
    const view: RouteFillView = { ...VIEW, detail: null };
    render(<RouteFillDialog api={openApi({}, view)} onClose={vi.fn()} onAskControl={null} />);

    const form = document.body.querySelector(".bear-rf-form") as HTMLElement;
    expect(form.textContent).toBe("");
    expect(screen.getByRole("navigation", { name: s.fillTitle })).toBeTruthy();
    expect((screen.getByRole("button", { name: s.next }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("关掉弹框调 onClose", async () => {
    const onClose = vi.fn();
    render(<RouteFillDialog api={openApi()} onClose={onClose} onAskControl={null} />);

    await userEvent.click(screen.getByRole("button", { name: s.close }));
    expect(onClose).toHaveBeenCalled();
  });

  it("打开时焦点不落在「关闭」上", () => {
    render(<RouteFillDialog api={openApi()} onClose={vi.fn()} onAskControl={null} />);

    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: s.close }));
  });
});
