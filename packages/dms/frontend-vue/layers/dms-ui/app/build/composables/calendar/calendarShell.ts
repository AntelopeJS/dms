import { optionObject } from "./calendarOptions";

import type {
  CalendarDetailsContainer,
  CalendarLegend,
  CalendarSidebar,
  CalendarSidebarSection,
  CalendarToolbar,
} from "../../../types/calendar.generated";
import type { CalendarOptions } from "./calendarModel";

/** Every part of the toolbar, each on or off. */
export type ResolvedCalendarToolbar = Required<CalendarToolbar>;

const TOOLBAR_DEFAULTS: ResolvedCalendarToolbar = {
  title: true,
  today: true,
  navigation: true,
  viewSwitcher: true,
  datePicker: false,
  refresh: false,
  exportIcs: false,
  print: false,
};

/** The toolbar's parts, `null` without a toolbar. */
export function resolveToolbar(
  toolbar: CalendarOptions["toolbar"],
): ResolvedCalendarToolbar | null {
  if (toolbar === false) return null;
  if (toolbar === true || toolbar === undefined) return { ...TOOLBAR_DEFAULTS };
  return { ...TOOLBAR_DEFAULTS, ...toolbar };
}

/** The sidebar with its defaults applied. */
export interface ResolvedCalendarSidebar {
  position: "left" | "right";
  width: number;
  sections: CalendarSidebarSection[];
  tip?: CalendarSidebar["tip"];
}

const CALENDAR_SIDEBAR_WIDTH = 264;
const DEFAULT_SIDEBAR_SECTIONS: CalendarSidebarSection[] = [
  "miniCalendar",
  "categories",
];

/** The sidebar, `null` when `sidebar` is `false`. */
export function resolveSidebar(
  sidebar: CalendarOptions["sidebar"],
): ResolvedCalendarSidebar | null {
  if (sidebar === false) return null;
  const given: CalendarSidebar = optionObject(sidebar) ?? {};
  return {
    position: given.position ?? "left",
    width: given.width ?? CALENDAR_SIDEBAR_WIDTH,
    sections: given.sections ?? DEFAULT_SIDEBAR_SECTIONS,
    tip: given.tip,
  };
}

/** The legend with its defaults applied. */
export interface ResolvedCalendarLegend {
  /** In the sidebar's `categories` section, else above the views. */
  inSidebar: boolean;
  toggles: boolean;
  counts: boolean;
  title?: CalendarLegend["title"];
}

/**
 * The legend, `null` without one (`legend: false`, or no category). It sits in
 * the sidebar when the sidebar lists the categories, else above the views.
 */
export function resolveLegend(
  legend: CalendarOptions["legend"],
  categories: number,
  sidebarListsCategories: boolean,
): ResolvedCalendarLegend | null {
  if (legend === false || categories === 0) return null;
  const given: CalendarLegend = optionObject(legend) ?? {};
  return {
    inSidebar: sidebarListsCategories,
    toggles: given.toggles ?? true,
    counts: given.counts ?? true,
    title: given.title,
  };
}

/** What a container width makes of the shell. */
export interface CalendarShellInput {
  width: number;
  compact: boolean;
  sidebar: ResolvedCalendarSidebar | null;
  /** The sidebar column is unfolded (wide container). */
  sidebarOpen: boolean;
  /** The sidebar sheet is open over the calendar (compact container). */
  overlayOpen: boolean;
  details: CalendarDetailsContainer;
  viewCount: number;
  viewSwitcher: boolean;
}

/** How the sidebar shows: a column, folded to a button, a sheet over the calendar. */
export type CalendarSidebarMode = "none" | "column" | "folded" | "overlay";

export interface CalendarShellLayout {
  sidebar: CalendarSidebarMode;
  switcher: "none" | "segmented" | "select";
  /** Where details open: a popover becomes a drawer in a compact container. */
  details: CalendarDetailsContainer;
}

const TOOLBAR_BASE_WIDTH = 480;
const SEGMENT_WIDTH = 80;

function sidebarMode(input: CalendarShellInput): CalendarSidebarMode {
  if (!input.sidebar) return "none";
  if (input.compact) return input.overlayOpen ? "overlay" : "folded";
  return input.sidebarOpen ? "column" : "folded";
}

function switcherMode(
  input: CalendarShellInput,
): CalendarShellLayout["switcher"] {
  if (!input.viewSwitcher || input.viewCount <= 1) return "none";
  if (input.compact) return "select";
  const needed = TOOLBAR_BASE_WIDTH + SEGMENT_WIDTH * input.viewCount;
  return input.width >= needed ? "segmented" : "select";
}

function detailsMode(input: CalendarShellInput): CalendarDetailsContainer {
  return input.details === "popover" && input.compact
    ? "drawer"
    : input.details;
}

/** The shell at a container width. */
export function resolveShellLayout(
  input: CalendarShellInput,
): CalendarShellLayout {
  return {
    sidebar: sidebarMode(input),
    switcher: switcherMode(input),
    details: detailsMode(input),
  };
}

/** The height of the block: `fill` takes what its parent gives, else a CSS length. */
export interface CalendarHeight {
  fill: boolean;
  height?: string;
}

/** Where the block stands, for its height. */
export interface CalendarHeightSetting {
  /** The page gives the block the height left (the last block of a `fillHeight` page). */
  fillsHeight: boolean;
  /** In a drawer or a modal body. */
  inContainer: boolean;
}

const CALENDAR_DEFAULT_HEIGHT = "44rem";
const FILL = "fill";

/**
 * `height`, else `fill` where the block has height to fill (its page gives
 * it, or it sits in a drawer or a modal body), else 44rem. `fill` where no
 * parent gives a height falls back to 44rem.
 */
export function resolveCalendarHeight(
  height: string | undefined,
  setting: CalendarHeightSetting,
): CalendarHeight {
  const hasRoom = setting.fillsHeight || setting.inContainer;
  const value = height ?? (hasRoom ? FILL : CALENDAR_DEFAULT_HEIGHT);
  if (value !== FILL) return { fill: false, height: value };
  return hasRoom
    ? { fill: true }
    : { fill: false, height: CALENDAR_DEFAULT_HEIGHT };
}

export const CALENDAR_UPCOMING_COUNT = 5;

/** An attribute selector matching a value exactly (quotes and backslashes escaped). */
export function attributeSelector(name: string, value: string): string {
  return `[${name}="${value.replace(/["\\]/g, "\\$&")}"]`;
}
