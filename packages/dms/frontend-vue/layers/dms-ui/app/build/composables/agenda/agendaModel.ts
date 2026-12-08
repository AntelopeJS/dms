import type { ComputedRef, Ref } from "vue";
import type { BlockText } from "#dms-core/app/types/composed-text";
import type {
  AgendaCalendar,
  AgendaDetailsContainer,
  AgendaEvent,
  AgendaEventActionSerialized,
  AgendaField,
  AgendaResource,
  AgendaResourceGroup,
  AgendaTimelineScale,
  AgendaToolbarActionSerialized,
  AgendaView,
  AgendaViewType,
  FullAgendaPropsSerialized,
} from "../../../types/full-agenda.generated";
import type { AgendaChange } from "../../../types/full-agenda-save.generated";
import type { UseBlockSave } from "../block-save/useBlockSave";
import type { AgendaFormDefaults } from "./agendaForm";
import type { AgendaDragController, AgendaDropTarget } from "./agendaDragModel";
import type { AgendaResourceSection } from "./agendaResources";

/** A day of the zone the agenda draws in, `YYYY-MM-DD`. */
export type AgendaDayKey = string;

/** A day of the range shown. */
export interface AgendaDay {
  key: AgendaDayKey;
  /** Epoch ms of the day's midnight in the agenda's zone. */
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
export interface ResolvedAgendaView extends Required<
  Pick<
    AgendaView,
    "id" | "type" | "hiddenDays" | "dayStart" | "dayEnd" | "slotMinutes"
  >
> {
  label: string;
  duration: number;
  /** `timeline` only: what a column stands for, `slot` without slots already turned into `hour`. */
  scale?: AgendaTimelineScale;
  /** `resources` and `timeline` only: at most this many resources shown at once, `undefined` for every one. */
  resourcesAtOnce?: number;
}

/** The options of the block as it receives them. */
export type FullAgendaOptions = FullAgendaPropsSerialized;

/** The range a view shows around its anchor day. */
export interface AgendaRange {
  /** First day shown. */
  from: AgendaDayKey;
  /** Last day shown, inclusive. */
  to: AgendaDayKey;
  /** The days shown, hidden days left out (a `month` view keeps whole weeks). */
  days: AgendaDay[];
  /** Epoch ms bounds: start of `from`, end of `to`. */
  start: number;
  end: number;
}

/** The CSS an event is painted with, from its colour or its calendar's. */
export interface AgendaPaint {
  /** Tint behind the text. */
  background: string;
  /** The solid edge. */
  bar: string;
  /** Text on the tint. */
  text: string;
}

/** Where a change of an occurrence stands: kept until the user saves, being written, or waiting for Overwrite or Discard. */
export type AgendaOccurrenceState = "staged" | "saving" | "conflict";

/**
 * An event as the views draw it: normalized (end filled in, colour and
 * permissions resolved), a recurring event expanded into one occurrence per
 * repetition, changes not written laid over it.
 */
export interface AgendaOccurrence {
  /** The event id, or `<event id>@<day>` for an occurrence of a recurring event. */
  key: string;
  /** The event as read (with changes not written applied). */
  event: AgendaEvent;
  allDay: boolean;
  /** Epoch ms. All-day: midnight of the first day; end: midnight after the last day. */
  start: number;
  end: number;
  startDay: AgendaDayKey;
  /** Last day it covers, inclusive (a timed event ending at midnight ends the day before). */
  endDay: AgendaDayKey;
  /** Minutes from midnight in the agenda's zone, of `start` and `end`. */
  startMinutes: number;
  endMinutes: number;
  calendar?: AgendaCalendar;
  /** The resources its event is planned on, none for `[]`. */
  resourceIds: string[];
  paint: AgendaPaint;
  canMove: boolean;
  canResize: boolean;
  canDelete: boolean;
  /** Where a click opens it; `false` nothing. */
  details: AgendaDetailsContainer | false;
  /** Set while it has a change being written or in conflict. */
  state?: AgendaOccurrenceState;
  /** For an occurrence of a recurring event. */
  recurring?: AgendaRecurringRef;
}

export interface AgendaRecurringRef {
  seriesId: string;
  /** Day of the occurrence's start. */
  occurrence: AgendaDayKey;
}

/** A placement to create an event on. */
export interface AgendaPlacement {
  start: number;
  end: number;
  allDay: boolean;
}

/** What the details show and edit. */
export interface AgendaDetailsState {
  /** The occurrence open, `null` for a new event. */
  occurrence: AgendaOccurrence | null;
  /** A new event's placement. */
  placement?: AgendaPlacement;
  /**
   * What a new event starts with besides its placement, fixed when the form
   * opens: its calendar is the first one shown then, so hiding it later in the
   * legend does not change what the form saves.
   */
  prefill?: AgendaFormDefaults;
  mode: "view" | "edit";
  container: AgendaDetailsContainer;
}

/** Formatting in the agenda's zone and the reader's locale. */
export interface AgendaFormat {
  locale: ComputedRef<string>;
  /** "09:30" / "9:30 AM". */
  time: (epochMs: number) => string;
  /** "09:30 – 10:15", or the start alone when `end` is absent. */
  timeRange: (start: number, end?: number) => string;
  /** A day key in the given style ("Mon 28", "Monday 28 September 2026", "28 September 2026"). */
  day: (
    key: AgendaDayKey,
    style: "short" | "medium" | "long" | "date" | "weekday" | "weekdayShort",
  ) => string;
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
export interface ResolvedAgendaOptions {
  raw: FullAgendaOptions;
  editable: boolean;
  canCreate: boolean;
  createTrigger: "click" | "doubleClick" | "drag";
  dayStartMinutes: number;
  dayEndMinutes: number;
  slotMinutes: number;
  hourHeight: number;
  scrollMinutes: number;
  weekStartsOn: 0 | 1 | 6;
  hiddenDays: number[];
  timeZone: string;
  fields: AgendaField[];
  eventActions: AgendaEventActionSerialized[];
  toolbarActions: AgendaToolbarActionSerialized[];
}

/** A change on its way to the route, with what the agenda keeps of it locally. */
export interface AgendaEdit extends AgendaChange {
  /** The event before the change, for the words that name it. Absent for a new event. */
  base?: AgendaEvent;
}

/** What the save bar and Ctrl+S read of the save core of a `staged` agenda. */
export type AgendaStagedSave = Pick<
  UseBlockSave<AgendaEdit, AgendaEvent>,
  "count" | "sendable" | "isSaving" | "requestSave" | "discardAll"
>;

/** What `useAgenda` provides to every part of the block (`useAgendaContext()`). */
export interface AgendaContext {
  componentId: string;
  pageId: string;
  options: ComputedRef<ResolvedAgendaOptions>;
  format: AgendaFormat;

  /** Navigation. */
  views: ComputedRef<ResolvedAgendaView[]>;
  /** The view drawn (the day view in a narrow container). */
  view: ComputedRef<ResolvedAgendaView>;
  /** The view picked in the switcher. */
  pickedViewId: Ref<string>;
  setView: (id: string) => void;
  /** The day the range is built around. */
  anchor: Ref<AgendaDayKey>;
  range: ComputedRef<AgendaRange>;
  today: ComputedRef<AgendaDayKey>;
  go: (step: 1 | -1) => void;
  goToday: () => void;
  goTo: (day: AgendaDayKey, viewType?: AgendaViewType) => void;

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
  calendars: ComputedRef<AgendaCalendar[]>;
  /** The occurrences in range, after the legend, search and facets. */
  occurrences: ComputedRef<AgendaOccurrence[]>;
  /** Occurrences of the range per calendar id, before the legend hides any. */
  calendarCounts: ComputedRef<Map<string, number>>;
  /** The resources of the block and of the route's answer; the route's wins for an id both declare. */
  resources: ComputedRef<AgendaResource[]>;
  resourceGroups: ComputedRef<AgendaResourceGroup[]>;
  /**
   * The resources a `resources` or `timeline` view draws, in the order
   * declared: those the sidebar did not hide, or the ones it picked when the
   * view has `resourcesAtOnce`.
   */
  shownResources: ComputedRef<AgendaResource[]>;
  /** The resources by group, for the sidebar. */
  resourceSections: ComputedRef<AgendaResourceSection[]>;
  /** The occurrences planned on each shown resource, by resource id (empty outside a `resources` or `timeline` view). */
  resourceOccurrences: ComputedRef<Map<string, AgendaOccurrence[]>>;
  isResourceShown: (resourceId: string) => boolean;
  /** Hides or shows a resource, or picks it in a view with `resourcesAtOnce`. */
  toggleResource: (resourceId: string) => void;
  /** The groups folded in a `timeline`. */
  foldedGroups: Ref<Set<string>>;
  toggleGroup: (groupId: string) => void;
  hiddenCalendars: Ref<Set<string>>;
  toggleCalendar: (calendarId: string) => void;
  search: Ref<string>;
  facetValues: Ref<Record<string, string[]>>;

  /** Editing. */
  drag: AgendaDragController;
  /**
   * Places a change (drawn at once, then written). Resolves `false` when it
   * was not placed (editing off, the scope prompt abandoned) or the route
   * refused it.
   */
  apply: (
    change: AgendaChange,
    occurrence?: AgendaOccurrence,
  ) => Promise<boolean>;
  /** A click on an empty spot (create with `click` or `doubleClick`). */
  clickEmpty: (target: AgendaDropTarget, double: boolean) => void;
  /** Opens the form of a new event on a placement, planned on `resourceId` when it is given. */
  createAt: (placement: AgendaPlacement, resourceId?: string) => void;
  remove: (occurrence: AgendaOccurrence) => Promise<void>;
  /** The edits kept for the user to save, drawn over the events. `null` unless editing is on and `saveMode` is `staged`. */
  stagedSave: ComputedRef<AgendaStagedSave | null>;

  /** Details. */
  details: Ref<AgendaDetailsState | null>;
  open: (occurrence: AgendaOccurrence) => void;
  closeDetails: () => void;
  runEventAction: (
    action: AgendaEventActionSerialized,
    occurrence: AgendaOccurrence,
  ) => void;
  runToolbarAction: (action: AgendaToolbarActionSerialized) => void;
  /** Keyboard focus among occurrences (arrows, Enter). */
  focusedKey: Ref<string | null>;

  /** A block text (`BlockText`) as a string, composed and translated. */
  text: (value: BlockText | undefined) => string;
  /** The current instant, moved every minute (the now line, "upcoming"). */
  now: Ref<number>;
  /** Something was read: an empty agenda is not one still loading. */
  hasData: ComputedRef<boolean>;
  /** Editing is on (a `saveUrl`). */
  editable: ComputedRef<boolean>;
  /** The polite live region's message: a range step, a navigation. */
  liveMessage: Ref<string>;
  announce: (message: string) => void;
  /** "Design standup, Monday 26 October 09:00 to 09:15, calendar Design": a chip's aria-label. */
  describe: (occurrence: AgendaOccurrence) => string;
  /** The toolbar's "+ New": a new event at the next hour of today (or of the range's first day). */
  createNew: () => void;
  /** Downloads the occurrences shown as an `.ics` file. */
  exportIcs: () => void;
  /**
   * The next occurrences from now, from the data in hand, legend, search
   * and facets applied, soonest first. A route that answers only the range
   * shown gives only that range's events.
   */
  upcoming: ComputedRef<AgendaOccurrence[]>;
  /** The occurrences of any days (the mini calendar's month), from the data in hand, filters applied. */
  occurrencesIn: (from: AgendaDayKey, to: AgendaDayKey) => AgendaOccurrence[];
  /** The last change the route refused, with its message, for the details form to show. */
  lastRefusal: Ref<AgendaRefusal | null>;
}

/** A change the route refused, and why. */
export interface AgendaRefusal {
  /** The event the change named. */
  id?: string;
  /** A new event's temporary id. */
  tempId?: string;
  message: string;
  /** The form field the refusal is about: the form shows it there. */
  field?: string;
}

/** What the DMS calendar emits when a day is picked: a day key, else nothing the agenda reads. */
export type AgendaCalendarPick =
  | string
  | { start: string | undefined; end: string | undefined }
  | string[]
  | null
  | undefined;
