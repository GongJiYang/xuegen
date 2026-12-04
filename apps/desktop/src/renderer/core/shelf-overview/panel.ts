/** What the skins get for the 书房 dialog's progress table: tabs, the pick, and the ready-to-draw view. */
import type { AsyncState } from "../board/state.js";
import { shelfOverviewView, type BookTab, type ShelfOverviewView } from "./view.js";
import type { ShelfOverviewResource } from "./use-shelf-overview.js";

export interface ShelfOverviewPanel {
  tabs: BookTab[];
  selected: string | null;
  onSelect(slug: string): void;
  view: AsyncState<ShelfOverviewView | null>;
}

/** Mixed into `ReadingPanelProps` (contract.ts has no room for a new block). */
export interface ShelfOverviewProps {
  /** The 书房 dialog's whole-book progress (batch6-shelf ④ 6–8); absent where nothing feeds it (the gallery). */
  shelfOverview?: ShelfOverviewPanel | undefined;
  /** 弹框里的「看要点」: close the dialog and open the digest in the 总控 reader. */
  onViewDigest?: ((slug: string, short: string, index: number) => void) | undefined;
}

export function overviewPanel(resource: ShelfOverviewResource): ShelfOverviewPanel {
  const { state } = resource;
  return {
    tabs: resource.tabs,
    selected: resource.selected,
    onSelect: resource.select,
    view:
      state.status === "ready"
        ? { status: "ready", value: state.value === null ? null : shelfOverviewView(state.value, resource.item) }
        : state,
  };
}
