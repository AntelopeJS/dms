import { optionObject } from "./agendaOptions";

import type {
  AgendaDetailsContainer,
  AgendaLegend,
  AgendaSidebar,
  AgendaSidebarSection,
  AgendaToolbar,
} from "../../../types/full-agenda.generated";
import type { FullAgendaOptions } from "./agendaModel";

/** Every part of the toolbar, each on or off. */
export type ResolvedAgendaToolbar = Required<AgendaToolbar>;

const TOOLBAR_DEFAULTS: ResolvedAgendaToolbar = {
  title: true,
  today: true,
  navigation: true,
  viewSwitcher: true,
  datePicker: false,
  refresh: false,
  exportIcs: false,
};

/** The toolbar's parts, `null` without a toolbar. */
export function resolveToolbar(
  toolbar: FullAgendaOptions["toolbar"],
): ResolvedAgendaToolbar | null {
  if (toolbar === false) return null;
  if (toolbar === true || toolbar === undefined) return { ...TOOLBAR_DEFAULTS };
  return { ...TOOLBAR_DEFAULTS, ...toolbar };
}

/** The sidebar with its defaults applied. */
export interface ResolvedAgendaSidebar {
  position: "left" | "right";
  width: number;
  sections: AgendaSidebarSection[];
  tip?: AgendaSidebar["tip"];
}

export const AGENDA_SIDEBAR_WIDTH = 264;
const DEFAULT_SIDEBAR_SECTIONS: AgendaSidebarSection[] = [
  "miniCalendar",
  "calendars",
];

/** The sidebar, `null` when `sidebar` is `false`. */
export function resolveSidebar(
  sidebar: FullAgendaOptions["sidebar"],
): ResolvedAgendaSidebar | null {
  if (sidebar === false) return null;
  const given: AgendaSidebar = optionObject(sidebar) ?? {};
  return {
    position: given.position ?? "left",
    width: given.width ?? AGENDA_SIDEBAR_WIDTH,
    sections: given.sections ?? DEFAULT_SIDEBAR_SECTIONS,
    tip: given.tip,
  };
}

/** The legend with its defaults applied. */
export interface ResolvedAgendaLegend {
  /** In the sidebar's `calendars` section, else above the views. */
  inSidebar: boolean;
  toggles: boolean;
  counts: boolean;
  title?: AgendaLegend["title"];
}

/**
 * The legend, `null` without one (`legend: false`, or no calendar). It sits in
 * the sidebar when the sidebar lists the calendars, else above the views.
 */
export function resolveLegend(
  legend: FullAgendaOptions["legend"],
  calendars: number,
  sidebarListsCalendars: boolean,
): ResolvedAgendaLegend | null {
  if (legend === false || calendars === 0) return null;
  const given: AgendaLegend = optionObject(legend) ?? {};
  return {
    inSidebar: sidebarListsCalendars,
    toggles: given.toggles ?? true,
    counts: given.counts ?? true,
    title: given.title,
  };
}

/** What a container width makes of the shell. */
export interface AgendaShellInput {
  width: number;
  compact: boolean;
  sidebar: ResolvedAgendaSidebar | null;
  /** The sidebar column is unfolded (wide container). */
  sidebarOpen: boolean;
  /** The sidebar sheet is open over the agenda (compact container). */
  overlayOpen: boolean;
  details: AgendaDetailsContainer;
  viewCount: number;
  viewSwitcher: boolean;
}

/** How the sidebar shows: a column, folded to a button, a sheet over the agenda. */
export type AgendaSidebarMode = "none" | "column" | "folded" | "overlay";

export interface AgendaShellLayout {
  sidebar: AgendaSidebarMode;
  switcher: "none" | "segmented" | "select";
  /** Where details open: a popover becomes a drawer in a compact container. */
  details: AgendaDetailsContainer;
}

/** Pixels the toolbar needs besides the views' segments. */
const TOOLBAR_BASE_WIDTH = 480;
const SEGMENT_WIDTH = 80;

function sidebarMode(input: AgendaShellInput): AgendaSidebarMode {
  if (!input.sidebar) return "none";
  if (input.compact) return input.overlayOpen ? "overlay" : "folded";
  return input.sidebarOpen ? "column" : "folded";
}

function switcherMode(input: AgendaShellInput): AgendaShellLayout["switcher"] {
  if (!input.viewSwitcher || input.viewCount <= 1) return "none";
  if (input.compact) return "select";
  const needed = TOOLBAR_BASE_WIDTH + SEGMENT_WIDTH * input.viewCount;
  return input.width >= needed ? "segmented" : "select";
}

function detailsMode(input: AgendaShellInput): AgendaDetailsContainer {
  return input.details === "popover" && input.compact
    ? "drawer"
    : input.details;
}

/** The shell at a container width. */
export function resolveShellLayout(input: AgendaShellInput): AgendaShellLayout {
  return {
    sidebar: sidebarMode(input),
    switcher: switcherMode(input),
    details: detailsMode(input),
  };
}

/** The height of the block: `fill` takes what its parent gives, else a CSS length. */
export interface AgendaHeight {
  fill: boolean;
  height?: string;
}

/** Where the block stands, for its height. */
export interface AgendaHeightSetting {
  /** The page gives the block the height left (the last block of a `fillHeight` page). */
  fillsHeight: boolean;
  /** In a drawer or a modal body. */
  inContainer: boolean;
}

export const AGENDA_DEFAULT_HEIGHT = "44rem";
const FILL = "fill";

/**
 * `height`, else `fill` where the block has height to fill (its page gives
 * it, or it sits in a drawer or a modal body), else 44rem. `fill` where no
 * parent gives a height falls back to 44rem.
 */
export function resolveAgendaHeight(
  height: string | undefined,
  setting: AgendaHeightSetting,
): AgendaHeight {
  const hasRoom = setting.fillsHeight || setting.inContainer;
  const value = height ?? (hasRoom ? FILL : AGENDA_DEFAULT_HEIGHT);
  if (value !== FILL) return { fill: false, height: value };
  return hasRoom
    ? { fill: true }
    : { fill: false, height: AGENDA_DEFAULT_HEIGHT };
}

export const AGENDA_UPCOMING_COUNT = 5;

/** An attribute selector matching a value exactly (quotes and backslashes escaped). */
export function attributeSelector(name: string, value: string): string {
  return `[${name}="${value.replace(/["\\]/g, "\\$&")}"]`;
}
