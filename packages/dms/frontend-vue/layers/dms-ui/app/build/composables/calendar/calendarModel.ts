import type { ComputedRef, Ref } from "vue";
import type { BlockText } from "#dms-core/app/types/composed-text";
import type {
  CalendarCategory,
  CalendarChange,
  CalendarDetailsContainer,
  CalendarEvent,
  CalendarEventActionSerialized,
  CalendarField,
  CalendarPropsSerialized,
  CalendarResource,
  CalendarResourceGroup,
  CalendarTimelineScale,
  CalendarCustomButtonSerialized,
  CalendarViewType,
} from "../../../types/calendar.generated";
import type { UseBlockSave } from "../block-save/useBlockSave";
import type { CalendarFormDefaults } from "./calendarForm";
import type {
  CalendarDragController,
  CalendarDropTarget,
} from "./calendarDragModel";
import type { CalendarResourceSection } from "./calendarResources";

/** A day of the zone the calendar draws in, `YYYY-MM-DD`. */
export type CalendarDayKey = string;

/** A day of the range shown. */
export interface CalendarDay {
  key: CalendarDayKey;
  /** Epoch ms of the day's midnight in the calendar's zone. */
  start: number;
  /** Epoch ms of the next day's midnight (23 or 25 h later on a DST change). */
  end: number;
  /** 0 Sunday … 6 Saturday. */
  weekday: number;
  /** 1–31. */
  dayOfMonth: number;
  /** 0–11. */
  month: number;
  year: number;
  isToday: boolean;
  /** `month` view: the day belongs to the month shown. */
  inMonth: boolean;
  /** ISO week number. */
  week: number;
}

/** A view with its defaults applied. */
export interface ResolvedCalendarView {
  id: string;
  type: CalendarViewType;
  hiddenDays: number[];
  dayStart: string;
  dayEnd: string;
  label: string;
  duration: number;
  /** `timeline` only: what a column stands for, `slot` without slots already turned into `hour`. */
  scale?: CalendarTimelineScale;
  /** `resources` and `timeline` only: at most this many resources shown at once, `undefined` for every one. */
  resourcesAtOnce?: number;
}

/** The options of the block as it receives them. */
export type CalendarOptions = CalendarPropsSerialized;

/** The range a view shows around its anchor day. */
export interface CalendarViewRange {
  /** First day shown. */
  from: CalendarDayKey;
  /** Last day shown, inclusive. */
  to: CalendarDayKey;
  /** The days shown, hidden days left out (a `month` view keeps whole weeks). */
  days: CalendarDay[];
  /** Epoch ms bounds: start of `from`, end of `to`. */
  start: number;
  end: number;
}

/** The CSS an event is painted with, from its colour or its category's. */
export interface CalendarPaint {
  /** Tint behind the text. */
  background: string;
  /** The solid edge. */
  bar: string;
  /** Text on the tint. */
  text: string;
}

/** Where a change of an occurrence stands: kept until the user saves, being written, or waiting for Overwrite or Discard. */
export type CalendarOccurrenceState = "staged" | "saving" | "conflict";

/**
 * An event as the views draw it: normalized (end filled in, colour and
 * permissions resolved), a recurring event expanded into one occurrence per
 * repetition, changes not written laid over it.
 */
export interface CalendarOccurrence {
  /** The event id, or `<event id>@<day>` for an occurrence of a recurring event. */
  key: string;
  /** The event as read (with changes not written applied). */
  event: CalendarEvent;
  allDay: boolean;
  /** Epoch ms. All-day: midnight of the first day; end: midnight after the last day. */
  start: number;
  end: number;
  startDay: CalendarDayKey;
  /** Last day it covers, inclusive (a timed event ending at midnight ends the day before). */
  endDay: CalendarDayKey;
  /** Minutes from midnight in the calendar's zone, of `start` and `end`. */
  startMinutes: number;
  endMinutes: number;
  category?: CalendarCategory;
  /** The resources its event is planned on, none for `[]`. */
  resourceIds: string[];
  paint: CalendarPaint;
  canMove: boolean;
  canResize: boolean;
  /** Whether its details offer the form. */
  canEdit: boolean;
  canDelete: boolean;
  /** Where a click opens it; `false` nothing. */
  details: CalendarDetailsContainer | false;
  /** Set while it has a change being written or in conflict. */
  state?: CalendarOccurrenceState;
  /** For an occurrence of a recurring event. */
  recurring?: CalendarRecurringRef;
}

export interface CalendarRecurringRef {
  seriesId: string;
  /** Day of the occurrence's start. */
  occurrence: CalendarDayKey;
}

/** A placement to create an event on. */
export interface CalendarPlacement {
  start: number;
  end: number;
  allDay: boolean;
}

/** What the details show and edit. */
export interface CalendarDetailsState {
  /** The occurrence open, `null` for a new event. */
  occurrence: CalendarOccurrence | null;
  /** A new event's placement. */
  placement?: CalendarPlacement;
  /**
   * What a new event starts with besides its placement, fixed when the form
   * opens: its category is the first one shown then, so hiding it later in the
   * legend does not change what the form saves.
   */
  prefill?: CalendarFormDefaults;
  mode: "view" | "edit";
  container: CalendarDetailsContainer;
}

/** Formatting in the calendar's zone and the reader's locale. */
export interface CalendarFormat {
  locale: ComputedRef<string>;
  /** "09:30" / "9:30 AM". */
  time: (epochMs: number) => string;
  /** "09:30 – 10:15", or the start alone when `end` is absent. */
  timeRange: (start: number, end?: number) => string;
  /** A day key in the given style ("Mon 28", "Monday 28 September 2026", "28 September 2026"). */
  day: (
    key: CalendarDayKey,
    style: "short" | "medium" | "long" | "date" | "weekday" | "weekdayShort",
  ) => string;
  /** The day an instant falls on in the calendar's zone. */
  dayOf: (epochMs: number) => CalendarDayKey;
  /** "September 2026". */
  month: (year: number, month: number) => string;
  /** "September" (`month` 0–11). */
  monthName: (month: number) => string;
  /** The toolbar's period ("28 Sep – 4 Oct 2026"). */
  title: ComputedRef<string>;
  /** "1 h 30". */
  duration: (minutes: number) => string;
}

/** The resolved options: every default applied. */
export interface ResolvedCalendarOptions {
  raw: CalendarOptions;
  editable: boolean;
  canCreate: boolean;
  createTrigger: "click" | "doubleClick" | "drag";
  dayStartMinutes: number;
  dayEndMinutes: number;
  scrollMinutes: number;
  weekStartsOn: 0 | 1 | 6;
  hiddenDays: number[];
  timeZone: string;
  fields: CalendarField[];
  eventActions: CalendarEventActionSerialized[];
  customButtons: CalendarCustomButtonSerialized[];
}

/** A change on its way to the route, with what the calendar keeps of it locally. */
export interface CalendarEdit extends CalendarChange {
  /** The event before the change, for the words that name it. Absent for a new event. */
  base?: CalendarEvent;
}

/** What the save bar and Ctrl+S read of the save core of a `staged` calendar. */
export type CalendarStagedSave = Pick<
  UseBlockSave<CalendarEdit, CalendarEvent>,
  "count" | "sendable" | "isSaving" | "requestSave" | "discardAll"
>;

/** What `useCalendar` provides to every part of the block (`useCalendarContext()`). */
export interface CalendarContext {
  componentId: string;
  pageId: string;
  options: ComputedRef<ResolvedCalendarOptions>;
  format: CalendarFormat;

  /** Navigation. */
  views: ComputedRef<ResolvedCalendarView[]>;
  /** The view drawn (the day view in a narrow container). */
  view: ComputedRef<ResolvedCalendarView>;
  /** The view picked in the switcher. */
  pickedViewId: Ref<string>;
  setView: (id: string) => void;
  /** The day the range is built around. */
  anchor: Ref<CalendarDayKey>;
  range: ComputedRef<CalendarViewRange>;
  today: ComputedRef<CalendarDayKey>;
  go: (step: 1 | -1) => void;
  goToday: () => void;
  goTo: (day: CalendarDayKey, viewType?: CalendarViewType) => void;

  /** Layout. */
  rootEl: Ref<HTMLElement | null>;
  width: Ref<number>;
  compact: ComputedRef<boolean>;
  sidebarOpen: Ref<boolean>;

  /** Data. */
  loading: ComputedRef<boolean>;
  error: ComputedRef<unknown>;
  /**
   * The read of the range shown failed and nothing of another range is drawn in its place: the grid is that range,
   * empty, under the error band.
   */
  windowFailed: ComputedRef<boolean>;
  refresh: () => Promise<void>;
  categories: ComputedRef<CalendarCategory[]>;
  /** The occurrences in range, after the legend, search and quickFilters. */
  occurrences: ComputedRef<CalendarOccurrence[]>;
  /** Occurrences of the range per category id, before the legend hides any. */
  categoryCounts: ComputedRef<Map<string, number>>;
  /** The resources of the block and of the route's answer; the route's wins for an id both declare. */
  resources: ComputedRef<CalendarResource[]>;
  resourceGroups: ComputedRef<CalendarResourceGroup[]>;
  /**
   * The resources a `resources` or `timeline` view draws, in the order
   * declared: those the sidebar did not hide, or the ones it picked when the
   * view has `resourcesAtOnce`.
   */
  shownResources: ComputedRef<CalendarResource[]>;
  /** The resources by group, for the sidebar. */
  resourceSections: ComputedRef<CalendarResourceSection[]>;
  /** The occurrences planned on each shown resource, by resource id (empty outside a `resources` or `timeline` view). */
  resourceOccurrences: ComputedRef<Map<string, CalendarOccurrence[]>>;
  isResourceShown: (resourceId: string) => boolean;
  /** Hides or shows a resource, or picks it in a view with `resourcesAtOnce`. */
  toggleResource: (resourceId: string) => void;
  /** The groups folded in a `timeline`. */
  foldedGroups: Ref<Set<string>>;
  toggleGroup: (groupId: string) => void;
  hiddenCategories: Ref<Set<string>>;
  toggleCategory: (categoryId: string) => void;
  search: Ref<string>;
  quickFilterValues: Ref<Record<string, string[]>>;

  /** Editing. */
  drag: CalendarDragController;
  /**
   * Places a change (drawn at once, then written). Resolves `false` when it
   * was not placed (editing off, the scope prompt abandoned) or the route
   * refused it.
   */
  apply: (
    change: CalendarChange,
    occurrence?: CalendarOccurrence,
  ) => Promise<boolean>;
  /** A click on an empty spot (create with `click` or `doubleClick`). */
  clickEmpty: (target: CalendarDropTarget, double: boolean) => void;
  /** Opens the form of a new event on a placement, planned on `resourceId` when it is given. */
  createAt: (placement: CalendarPlacement, resourceId?: string) => void;
  remove: (occurrence: CalendarOccurrence) => Promise<void>;
  /** The edits kept for the user to save, drawn over the events. `null` unless editing is on and `saveMode` is `staged`. */
  stagedSave: ComputedRef<CalendarStagedSave | null>;

  /** Details. */
  details: Ref<CalendarDetailsState | null>;
  open: (occurrence: CalendarOccurrence) => void;
  closeDetails: () => void;
  runEventAction: (
    action: CalendarEventActionSerialized,
    occurrence: CalendarOccurrence,
  ) => void;
  runCustomButton: (action: CalendarCustomButtonSerialized) => void;
  /** Keyboard focus among occurrences (arrows, Enter). */
  focusedKey: Ref<string | null>;

  /** A block text (`BlockText`) as a string, composed and translated. */
  text: (value: BlockText | undefined) => string;
  /** The current instant, moved every minute (the now line, "upcoming"). */
  now: Ref<number>;
  /** Something was read: an empty calendar is not one still loading. */
  hasData: ComputedRef<boolean>;
  /** Editing is on (a `saveUrl`). */
  editable: ComputedRef<boolean>;
  /** The polite live region's message: a range step, a navigation. */
  liveMessage: Ref<string>;
  announce: (message: string) => void;
  /** "Design standup, Monday 26 October 09:00 to 09:15, category Design": a chip's aria-label. */
  describe: (occurrence: CalendarOccurrence) => string;
  /** The toolbar's "+ New": a new event at the next hour of today (or of the range's first day). */
  createNew: () => void;
  /** Downloads the occurrences shown as an `.ics` file. */
  exportIcs: () => void;
  /**
   * The next occurrences from now, from the data in hand, legend, search
   * and quickFilters applied, soonest first. A route that answers only the range
   * shown gives only that range's events.
   */
  upcoming: ComputedRef<CalendarOccurrence[]>;
  /** The occurrences of any days (the mini calendar's month), from the data in hand, filters applied. */
  occurrencesIn: (
    from: CalendarDayKey,
    to: CalendarDayKey,
  ) => CalendarOccurrence[];
  /** The last change the route refused, with its message, for the details form to show. */
  lastRefusal: Ref<CalendarRefusal | null>;
}

/** A change the route refused, and why. */
export interface CalendarRefusal {
  /** The event the change named. */
  id?: string;
  /** A new event's temporary id. */
  tempId?: string;
  message: string;
  /** The form field the refusal is about: the form shows it there. */
  field?: string;
}

/** What the DMS calendar emits when a day is picked: a day key, else nothing the calendar reads. */
export type CalendarDayPick =
  | string
  | { start: string | undefined; end: string | undefined }
  | string[]
  | null
  | undefined;
