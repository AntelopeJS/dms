import {
  CANVAS_KEYS,
  COMMENT_KEYS,
  matchesCombo,
  type KeyCombos,
} from "../../components/flow-canvas/canvasKeys";

/** How the viewer's shortcuts are grouped in the sheet, in the order the sheet lists them. */
export const MOCKUP_SHORTCUT_GROUPS = [
  "tools",
  "panels",
  "editing",
  "comments",
  "history",
  "overview",
  "preview",
  "canvas",
] as const;

export type MockupShortcutGroup = (typeof MOCKUP_SHORTCUT_GROUPS)[number];

/**
 * What the canvas shows: one page of the mockup as it is now, or of a past
 * version of it, read-only; every page of either side by side, in the
 * overview; a page as the dashboard runs it, in Preview, where a click
 * reaches the page unless the Comment tool is armed; the DB explorer over the
 * canvas, where no key reaches the page behind it; the canvas of the
 * Design system mode, where only the tools, the history, the sheet, the zoom
 * and the canvas scheme act; the Flows tab, where the same act but the
 * history; or the Questions tab and the build page, which have no canvas.
 */
export type MockupView =
  | "current"
  | "version"
  | "overview"
  | "overview_version"
  | "preview"
  | "database"
  | "design"
  | "flows"
  | "questions"
  | "build";

const PAGE_VIEWS: readonly MockupView[] = ["current", "version"];
const OVERVIEW_VIEWS: readonly MockupView[] = ["overview", "overview_version"];
const EVERY_VIEW: readonly MockupView[] = [...PAGE_VIEWS, ...OVERVIEW_VIEWS];
const CANVAS_VIEWS: readonly MockupView[] = [
  ...EVERY_VIEW,
  "preview",
  "design",
  "flows",
];
const EVERY_CANVAS: readonly MockupView[] = [...CANVAS_VIEWS, "database"];

/**
 * A shortcut of the viewer: the combinations that fire it, the first one being
 * the one shown, and the views it fires in, the current mockup's alone when
 * `views` is omitted.
 */
export interface MockupShortcut {
  group: MockupShortcutGroup;
  combos: KeyCombos;
  views?: readonly MockupView[];
}

/**
 * Every shortcut of the viewer, the one table the key handler, the tooltips
 * and the shortcuts sheet read. Each id names a locale text,
 * `dms.mockup.shortcut_<id>`. The table's order is the sheet's, and the order
 * a key tries the shortcuts it fires: Escape closes an open floating panel,
 * History or Health, before it steps back from the selection or a comment, and
 * those before it closes the page.
 */
export const MOCKUP_SHORTCUTS = {
  pointer_tool: {
    group: "tools",
    combos: CANVAS_KEYS.pointer_tool,
    views: CANVAS_VIEWS,
  },
  hand_tool: {
    group: "tools",
    combos: CANVAS_KEYS.hand_tool,
    views: CANVAS_VIEWS,
  },
  left_panel: {
    group: "panels",
    combos: [{ key: "[", typed: true }],
    views: PAGE_VIEWS,
  },
  right_panel: {
    group: "panels",
    combos: [{ key: "]", typed: true }],
    views: PAGE_VIEWS,
  },
  shortcuts: {
    group: "panels",
    combos: [{ key: "?", typed: true }],
    views: [...EVERY_VIEW, "preview", "design", "flows", "questions", "build"],
  },
  search: {
    group: "panels",
    combos: [{ key: "k", command: true }],
    views: [...EVERY_CANVAS, "questions", "build"],
  },
  select_previous: { group: "editing", combos: [{ key: "arrowup" }] },
  select_next: { group: "editing", combos: [{ key: "arrowdown" }] },
  move_up: { group: "editing", combos: [{ key: "arrowup", alt: true }] },
  move_down: { group: "editing", combos: [{ key: "arrowdown", alt: true }] },
  duplicate: { group: "editing", combos: [{ key: "d", command: true }] },
  remove: {
    group: "editing",
    combos: [{ key: "delete" }, { key: "backspace" }],
  },
  insert_placed: { group: "editing", combos: [{ key: "enter" }] },
  close_panel: {
    group: "panels",
    combos: [{ key: "escape" }],
    views: EVERY_CANVAS,
  },
  cancel: {
    group: "editing",
    combos: [{ key: "escape" }],
    views: ["current", "overview", "preview"],
  },
  comment: {
    group: "comments",
    combos: COMMENT_KEYS,
    views: ["current", "overview", "preview"],
  },
  undo: {
    group: "history",
    combos: CANVAS_KEYS.undo,
    views: ["current", "design"],
  },
  redo: {
    group: "history",
    combos: CANVAS_KEYS.redo,
    views: ["current", "design"],
  },
  back_to_current: {
    group: "history",
    combos: [{ key: "escape" }],
    views: ["version", "overview_version"],
  },
  close_page: {
    group: "overview",
    combos: [{ key: "escape" }],
  },
  close_build: {
    group: "overview",
    combos: [{ key: "escape" }],
    views: ["build"],
  },
  fit_all: {
    group: "overview",
    combos: CANVAS_KEYS.fit_all,
    views: CANVAS_VIEWS,
  },
  reset_zoom: {
    group: "overview",
    combos: CANVAS_KEYS.reset_zoom,
    views: CANVAS_VIEWS,
  },
  preview: {
    group: "preview",
    combos: [{ key: "p" }],
    views: [...PAGE_VIEWS, "preview"],
  },
  close_preview: {
    group: "preview",
    combos: [{ key: "escape" }],
    views: ["preview"],
  },
  canvas_scheme: {
    group: "canvas",
    combos: [{ key: "d", shift: true }],
    views: [...EVERY_VIEW, "design", "flows", "database"],
  },
  database_back: {
    group: "panels",
    combos: [{ key: "escape" }],
    views: ["database"],
  },
  close_database: {
    group: "panels",
    combos: [{ key: "escape" }],
    views: ["database"],
  },
} as const satisfies Record<string, MockupShortcut>;

export type MockupShortcutId = keyof typeof MOCKUP_SHORTCUTS;

function isShortcutId(value: string): value is MockupShortcutId {
  return Object.hasOwn(MOCKUP_SHORTCUTS, value);
}

const SHORTCUT_IDS: readonly MockupShortcutId[] =
  Object.keys(MOCKUP_SHORTCUTS).filter(isShortcutId);

function firesIn(shortcut: MockupShortcut, view: MockupView): boolean {
  return (shortcut.views ?? ["current"]).includes(view);
}

/** Marks the inspector, whose fields leave an Escape they did not take to the viewer. */
const INSPECTOR = "[data-dms-mockup-inspector]";

/**
 * Whether `event` is an Escape pressed in a field of the inspector that the
 * field did not take itself: the viewer steps back from the selection on it.
 */
export function isInspectorEscape(event: KeyboardEvent): boolean {
  return (
    event.key === "Escape" &&
    !event.defaultPrevented &&
    event.target instanceof HTMLElement &&
    event.target.closest(INSPECTOR) !== null
  );
}

/** Marks an open menu, popover, tooltip or dialog, which takes Escape itself. */
const DISMISSABLE_LAYER = "[data-dismissable-layer]";

/**
 * The shortcuts a key press fires in a view, in the table's order: the first
 * one that acts takes the key. None for Escape while a menu, a popover or a
 * dialog is open, which closes on it, nor for an arrow on a radio, which moves
 * the pick of its group.
 */
export function matchShortcuts(
  event: KeyboardEvent,
  view: MockupView = "current",
): MockupShortcutId[] {
  if (event.key === "Escape" && document.querySelector(DISMISSABLE_LAYER)) {
    return [];
  }
  if (
    event.key.startsWith("Arrow") &&
    event.target instanceof Element &&
    event.target.closest("[role=radio]")
  ) {
    return [];
  }
  return SHORTCUT_IDS.filter(
    (id) =>
      firesIn(MOCKUP_SHORTCUTS[id], view) &&
      MOCKUP_SHORTCUTS[id].combos.some((combo) => matchesCombo(combo, event)),
  );
}

/** The shortcuts of a group, in the sheet's order. */
export function shortcutsOf(group: MockupShortcutGroup): MockupShortcutId[] {
  return SHORTCUT_IDS.filter((id) => MOCKUP_SHORTCUTS[id].group === group);
}
