import { REORDER_HANDLE_CLASS } from "../../composables/table-view/useReorderHandles";
import { tv } from "../../utils/tv";
import { EYEBROW_CLASS } from "../../utils/eyebrow";

const PANEL_MATCH_BG = "bg-(--dms-surface-card)";

const HEADER_PLACEMENT = "header";

const HEADER_MATCH_BG = "bg-(--dms-bg-muted)";

const ROW_HOVER_BG = "hover:bg-elevated";
const ROW_HOVER_CELL_BG = "group-hover:bg-elevated";

const ROW_SELECTED_BG = "data-[selected=true]:bg-primary/10";
const ROW_SELECTED_CELL_BG =
  "group-data-[selected=true]:bg-[color-mix(in_srgb,var(--ui-primary)_10%,var(--dms-surface-card))]";

const ROW_OPEN_BG =
  "data-[open=true]:bg-primary/10 data-[open=true]:relative data-[open=true]:[&>td:first-child]:before:absolute data-[open=true]:[&>td:first-child]:before:inset-y-0 data-[open=true]:[&>td:first-child]:before:start-0 data-[open=true]:[&>td:first-child]:before:w-0.5 data-[open=true]:[&>td:first-child]:before:bg-primary";
const ROW_OPEN_CELL_BG =
  "group-data-[open=true]:bg-[color-mix(in_srgb,var(--ui-primary)_10%,var(--dms-surface-card))]";

const ROW_EXPANDED_BG = "data-[expanded=true]:bg-elevated";
const ROW_EXPANDED_CELL_BG = "group-data-[expanded=true]:bg-elevated";

const HEADER_SCROLL_SHADOW = "shadow-sm";

const FIRST_HEAD_CELL_GUTTER = "first:ps-4.5 [th:empty:first-child+&]:ps-4";
const FIRST_ROW_CELL_GUTTER = "first:ps-4.5 [td:empty:first-child+&]:ps-4";

const theme = tv({
  slots: {
    root: "flow-root overflow-hidden",
    header: "flex flex-wrap items-center gap-x-3 gap-y-2.5 py-3 ps-4.5 pe-3.5",
    caption:
      "me-auto flex min-w-0 items-center gap-2.5 text-sm leading-tight font-semibold tracking-tight text-highlighted",
    captionLabel: "truncate",
    captionCount: "font-label text-xs font-medium tabular-nums text-dimmed",
    captionCountPlaceholder: "h-3 w-6 rounded-sm",

    scrollFrame: "relative",

    tableRoot: "relative overflow-x-auto whitespace-nowrap",
    tableBase: "inline-block min-w-full align-middle",
    table: "text-default w-full min-w-full table-fixed text-left text-md/5",

    loadingBar:
      "pointer-events-none absolute inset-x-0 top-9 z-40 h-0.5 overflow-hidden",
    loadingBarIndicator:
      "absolute inset-y-0 start-0 w-1/2 rounded-pill bg-(--dms-accent-fill) animate-[carousel_1.3s_ease-in-out_infinite]",
    skeletonRow: "pointer-events-none",
    skeletonCell: "block h-2.5 rounded-md",

    archiveStrip:
      "flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b-thin border-(--dms-warning-line) bg-(--dms-warning-tint) py-2.25 ps-4.5 pe-3.5 text-md text-highlighted",
    archiveStripIcon: "size-4.25 shrink-0 text-warning",
    archiveStripText: "min-w-0",
    archiveStripTitle: "font-semibold",
    archiveStripDescription: "text-xs text-muted",
    archiveStripAction: "ms-auto",

    expandedCell:
      "border-b-thin border-default bg-(--dms-bg-muted) p-0 whitespace-normal in-[tr:last-child]:border-b-0",

    expandedBody:
      "sticky start-0 w-[var(--dms-table-viewport,auto)] pt-4 pb-4.5 pe-4.5 ps-4.5 sm:ps-17",

    emptyBody:
      "sticky start-0 w-[var(--dms-table-viewport,auto)] whitespace-normal",

    headCell: `${HEADER_MATCH_BG} ${FIRST_HEAD_CELL_GUTTER} border-b-default text-dimmed group relative touch-none select-none overflow-hidden border-b-thin h-9 px-3.5 py-0 ${EYEBROW_CLASS} last:pe-2.5`,
    headCellInternal: "flex w-full items-center justify-between gap-1",
    headLabel: "truncate",
    sortButton:
      "group/sort -mx-1.5 inline-flex min-w-0 cursor-pointer items-center gap-1 rounded-sm px-1.5 py-0.75 uppercase transition-colors hover:bg-elevated hover:text-default",
    sortIconBox: "inline-flex size-3 shrink-0",
    sortIdleIcon:
      "size-3 shrink-0 text-dimmed transition-colors group-hover/sort:text-highlighted",
    sortDefaultIcon:
      "size-3 shrink-0 text-muted transition-colors group-hover/sort:text-highlighted",
    colOptionsTrigger:
      "size-6 p-0 opacity-0 transition-opacity group-hover:opacity-100",
    colResizer:
      "bg-primary/40 absolute right-0 top-0 z-10 h-full w-1 cursor-col-resize touch-none select-none opacity-0 hover:opacity-100",

    row: `group ${ROW_SELECTED_BG} ${ROW_EXPANDED_BG} ${ROW_OPEN_BG}`,
    rowCell: `${FIRST_ROW_CELL_GUTTER} border-b-muted border-b-thin h-11 px-3.5 py-0 text-md last:pe-2.5 in-[tr:last-child]:border-b-0 group-data-[expanded=true]:border-b-transparent`,
    rowInternal: "transition-opacity duration-150",
    rowContainer: "relative",
    rowSpan: "line-clamp-1 text-ellipsis",

    rowSelection:
      "opacity-40 transition-opacity group-hover:opacity-100 focus-visible:opacity-100",
    rowAction:
      "flex items-center justify-end gap-1 opacity-40 transition-opacity group-hover:opacity-100 group-data-[selected=true]:opacity-100 focus-within:opacity-100 has-[[data-state=open]]:opacity-100",

    columnActiveSortIcon: "size-3 shrink-0 text-primary",

    groupCell: `${HEADER_MATCH_BG} border-b-thin border-default p-0`,
    groupHeader:
      "sticky start-0 flex h-9 w-[var(--dms-table-viewport,auto)] items-center gap-2 ps-4.5 pe-3.5 text-xs text-muted",
    groupToggle:
      "inline-flex min-w-0 items-center gap-2 hover:text-highlighted",
    groupCount:
      "rounded-sm bg-elevated px-1.25 py-px font-label text-2xs font-semibold tabular-nums text-dimmed",

    handleHeadCell: `${HEADER_MATCH_BG} border-b-default w-8 border-b-thin p-0`,
    handleCell:
      "border-b-muted w-8 border-b-thin ps-2 pe-0 in-[tr:last-child]:border-b-0",
    handle: REORDER_HANDLE_CLASS,
  },
  variants: {
    sortActive: {
      true: { sortButton: "font-bold text-highlighted" },
    },
    alignEnd: {
      true: {
        headCellInternal: "flex-row-reverse",
        sortButton: "flex-row-reverse",
      },
    },

    cellWrap: {
      true: {
        rowCell: "py-2.5",
        rowSpan: "line-clamp-none whitespace-normal [overflow-wrap:anywhere]",
      },
    },

    headerDivided: {
      true: {
        header: "border-b-thin border-default",
      },
    },

    tabsInline: {
      true: {
        header: "min-h-11 py-0",
      },
    },
    pinned: {
      left: {
        headCell: `${HEADER_MATCH_BG} sticky z-10`,
        rowCell: `${PANEL_MATCH_BG} ${ROW_SELECTED_CELL_BG} ${ROW_EXPANDED_CELL_BG} ${ROW_OPEN_CELL_BG} group-data-[presence=true]:bg-elevated dms-surface-backdrop sticky z-10`,
      },
      right: {
        headCell: `${HEADER_MATCH_BG} sticky z-10`,
        rowCell: `${PANEL_MATCH_BG} ${ROW_SELECTED_CELL_BG} ${ROW_EXPANDED_CELL_BG} ${ROW_OPEN_CELL_BG} group-data-[presence=true]:bg-elevated dms-surface-backdrop sticky z-10`,
      },
    },

    density: {
      default: "",
      compact: {
        headCell: "h-8",
        rowCell: "h-9 text-xs",
        loadingBar: "top-8",
      },
    },

    scrollArea: {
      true: {
        tableRoot: "overflow-y-auto overscroll-contain",
        table: "border-separate border-spacing-0",
        headCell: "sticky top-0 z-20",
      },
    },
    scrolled: {
      true: "",
    },

    archived: {
      true: {
        rowCell: "text-muted",
        rowAction: "opacity-100",
      },
    },

    loading: {
      true: {
        row: "cursor-wait hover:bg-transparent",
        rowInternal: "opacity-60 delay-200",
      },
    },
    rowClickable: {
      true: "",
    },
    isResizing: {
      true: {
        colResizer: "opacity-100",
      },
    },
    rowSelected: {
      true: {
        rowSelection: "opacity-100",
      },
    },

    prominent: {
      true: {
        rowAction: "opacity-100",
      },
    },
    presence: {
      true: {
        row: "bg-elevated",
      },
    },
  },
  compoundVariants: [
    {
      loading: false,
      rowClickable: true,
      class: {
        row: ROW_HOVER_BG,
      },
    },
    {
      loading: false,
      rowClickable: true,
      pinned: ["left", "right"],
      class: {
        rowCell: ROW_HOVER_CELL_BG,
      },
    },
    {
      scrollArea: true,
      pinned: ["left", "right"],
      class: {
        headCell: "z-30",
      },
    },
    {
      scrollArea: true,
      scrolled: true,
      class: {
        headCell: HEADER_SCROLL_SHADOW,
      },
    },
  ],
});

export {
  PANEL_MATCH_BG,
  HEADER_PLACEMENT,
  HEADER_MATCH_BG,
  ROW_HOVER_CELL_BG,
  theme,
};
