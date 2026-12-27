/**
 * The Calendar block: its factory, its builder and the options it receives.
 * The events, categories, views and fields it draws, and what it posts to its
 * save route, are in `calendar-types`, which this module re-exports. What a
 * module's routes call to read a request is in `calendar-route`.
 *
 * A module imports the block and every type of its contract from
 * `@antelopejs/interface-dms/base/calendar`, and its routes' helpers from
 * `@antelopejs/interface-dms/base/calendar-route`.
 *
 * Items tagged `@experimental` may change in any minor release.
 *
 * The dashboard's layer keeps a copy of the types of this module.
 *
 * @packageDocumentation
 */
import { Action, ComponentBuilder } from "../component";
import { declareEmbeddedBlocks } from "../page/internal/embedded-blocks";
import type { PermissionGate } from "../permission-gate";
import type { BlockConflictMode, BlockSaveMode } from "./block-save";
import { RegisterBlockType } from "./block-registry";
import { CALENDAR_SAMPLE } from "./internal/calendar-sample";
import { buildCalendarSchema } from "./internal/calendar-schema";
import {
  serializeCalendarActions,
  serveCalendarActions,
} from "./internal/calendar-serve";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";
import {
  BLOCK_EDIT_ACTION,
  withholdNestedSaveUrlWithoutEdit,
} from "./internal/save-grant";
import type { FieldCondition } from "./form-types";
import type {
  ActionTarget,
  ActionTargetSerialized,
} from "./types/action-target";
import type { BlockText } from "./types/composed-text";
import type { Tone } from "./types/tone";
import type { BaseComponentProps } from "./types";
import {
  CALENDAR_BUILT_IN_FIELDS,
  CALENDAR_TIMELINE_SCALES,
  CALENDAR_VALUE_FIELD_KINDS,
  CALENDAR_VIEW_TYPES,
  type CalendarCategory,
  type CalendarField,
  type CalendarFieldOption,
  type CalendarPropose,
  type CalendarResource,
  type CalendarResourceGroup,
  type CalendarSlot,
  type CalendarView,
  type CalendarViewType,
} from "./calendar-types";
import { targetBlock } from "./types/internal/action-target";

export * from "./calendar-types";

/** Where the calendar reads its events and writes its changes. */
export interface CalendarSource {
  /** Where events are read from, answering {@link CalendarData}. Takes `{{params.X}}` and `{{query.X}}`. */
  fetchUrl?: string;
  /** Where changes are written, receiving a {@link CalendarSaveRequest}. Without it, the calendar cannot be edited. */
  saveUrl?: string;
  /** Reads `fetchUrl` again on each event of these topics. */
  realtimeTopic?: string | string[];
}

/** The time the calendar draws: its zone, its week and its working hours. */
export interface CalendarTime {
  /** An IANA zone (`Europe/Brussels`). Defaults to the zone of the reader. */
  zone?: string;
  /** 0 Sunday, 1 Monday, 6 Saturday. Defaults to the regional preference of the reader. */
  weekStartsOn?: 0 | 1 | 6;
  /** Days of the week left out of every view (0 Sunday … 6 Saturday): `[0, 6]` for a working week. Defaults to none. */
  hiddenDays?: number[];
  /** First hour of time grids. Defaults to `00:00`. */
  dayStart?: string;
  /** Last hour of time grids. Defaults to `24:00`. */
  dayEnd?: string;
  /**
   * Shows week numbers in `month`, in every time grid (`day`, `week`, `days`,
   * `resources`) and in the mini calendar. Defaults to `false`.
   */
  weekNumbers?: boolean;
}

/** What creates an event: a click or a double click on an empty slot, or dragging over a range. */
export type CalendarCreateTrigger = "click" | "doubleClick" | "drag";

/**
 * Asks, or applies an edit of an occurrence to it alone or to its series.
 *
 * @experimental
 */
export type CalendarRecurringEdit = "ask" | "occurrence" | "series";

/** Where the details of an event open: a drawer on the right, a modal, or a popover on the event. */
export type CalendarDetailsContainer = "drawer" | "modal" | "popover";

/** How the calendar creates events. */
export interface CalendarCreate {
  /** Defaults to `click`. */
  trigger?: CalendarCreateTrigger;
  /** The label of the "New event" button of the toolbar. Defaults to "New event". */
  buttonLabel?: BlockText;
}

/** The details of an event: a drawer, a modal or a popover. */
export interface CalendarDetails {
  /** Defaults to `drawer`. In a narrow container, `popover` opens as a drawer. */
  container?: CalendarDetailsContainer;
  /** Opens the form at once on an editable event, in place of the read view with its Edit button. Defaults to `false`. */
  editDirectly?: boolean;
}

/** How events are created and edited from the calendar. */
export interface CalendarEditing {
  /** Creates events from the calendar. `true` for the defaults, `false` for none. Defaults to `true` when `source.saveUrl` is set. */
  create?: boolean | CalendarCreate;
  /**
   * The fields of the details form, in order. A built-in field left out is not
   * in the form. Defaults to the built-in fields, with `categoryId` only when
   * there are categories and `resourceIds` only when there are resources.
   */
  fields?: CalendarField[];
  /** Defaults to a drawer that opens on the read view. */
  details?: CalendarDetails;
}

/**
 * An action on an event, offered in its details.
 * `{{row.X}}` takes a field of the event (`id`, `title`, `start`, `end`,
 * `allDay`, `categoryId`, `location`) or a key of its `data`. On an occurrence
 * of a recurring event, `id` is the id of the series and `occurrence` the day
 * the occurrence starts.
 */
export interface CalendarEventActionSerialized {
  /** Unique among the event actions. */
  id: string;
  label: BlockText;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
  /** Defaults to `neutral`. */
  tone?: Tone;
  target: ActionTargetSerialized;
  /** Offers the action only on the events that meet the condition. Defaults to every event. */
  visibleWhen?: FieldCondition;
  /**
   * One letter: Shift and that letter runs the action on the event that has
   * the focus, where the action is offered. Defaults to none.
   */
  shortcut?: string;
}

/**
 * A button of the toolbar. `{{row.from}}`, `{{row.to}}` and `{{row.view}}`
 * take the range and the view shown.
 */
export interface CalendarCustomButtonSerialized {
  /** Unique among the custom buttons. */
  id: string;
  label: BlockText;
  /** The name of an icon drawn before the label. Defaults to none. */
  icon?: string;
  target: ActionTargetSerialized;
}

/**
 * A filter of the toolbar over one field of the events: an event field
 * (`categoryId`, `location`) or a key of its `data`. The values picked are
 * sent to `source.fetchUrl` as `quickFilter_<field>`.
 */
export interface CalendarQuickFilter {
  /**
   * An event field wins over a key of `data` with the same name. Two filters
   * cannot read the same field.
   */
  field: string;
  /** Shown while no value is picked. */
  label: BlockText;
  /** The name of an icon drawn before the label. Defaults to a funnel. */
  icon?: string;
  /** The text of the entry that clears the filter. Defaults to "All". */
  allLabel?: BlockText;
  /** An event stays shown when its field holds one of the values picked. */
  options: CalendarFieldOption[];
  /** The filter takes several choices at once. Defaults to `false`. */
  multiple?: boolean;
}

/** The parts of the toolbar. Each defaults to `true`, except `datePicker`, `refresh`, `exportIcs` and `print`. */
export interface CalendarToolbar {
  /** The title and the description of the block. */
  title?: boolean;
  /** A button that goes to the current day. */
  today?: boolean;
  /** The previous and next buttons. */
  navigation?: boolean;
  /** Hidden when the block offers one view. */
  viewSwitcher?: boolean;
  /** A click on the period opens a calendar to jump to a day. */
  datePicker?: boolean;
  /** A button that reads `source.fetchUrl` again. */
  refresh?: boolean;
  /** Downloads the events shown as an `.ics` file. */
  exportIcs?: boolean;
  /** Prints the period shown on an A4 landscape sheet. Without it, printing the page keeps the page's own sheet. */
  print?: boolean;
}

/**
 * The sections of the sidebar. `resources` lists the resources by group, and
 * is experimental. A click on one hides or shows its column or row, and in a
 * view with `resourcesAtOnce` it picks the resources shown.
 */
export const CALENDAR_SIDEBAR_SECTIONS = [
  "miniCalendar",
  "categories",
  "resources",
  "upcoming",
] as const;

/** A section of the sidebar. See {@link CALENDAR_SIDEBAR_SECTIONS}. */
export type CalendarSidebarSection = (typeof CALENDAR_SIDEBAR_SECTIONS)[number];

/** A column beside the views, on the left or on the right. */
export interface CalendarSidebar {
  /** Defaults to `left`. */
  position?: "left" | "right";
  /** The sections shown, in the order listed. Defaults to `miniCalendar` and `categories`. */
  sections?: CalendarSidebarSection[];
}

/**
 * The resources events are planned on, for the `resources` and `timeline`
 * views.
 *
 * @experimental
 */
export interface CalendarResourcesOptions {
  /** The resources, in the order drawn. */
  items?: CalendarResource[];
  /** The groups that `CalendarResource.group` names, in the order drawn. */
  groups?: CalendarResourceGroup[];
  /** The named parts of the day of a `timeline` by `slot`. See {@link CalendarSlot}. */
  slots?: CalendarSlot[];
}

/**
 * What an edit of an occurrence of a recurring event applies to.
 *
 * @experimental
 */
export interface CalendarRecurrenceOptions {
  /** Defaults to `ask`. */
  edit?: CalendarRecurringEdit;
}

/**
 * When changes reach the save route, and what surrounds the save.
 *
 * @experimental
 */
export interface CalendarSaving {
  /** When changes reach the save route: at once (`immediate`, the default) or when the user saves (`staged`). */
  mode?: BlockSaveMode;
  /** In `staged` mode, lists the changes, what each replaces and what it writes, before they are written. Defaults to `false`. */
  review?: boolean;
  /** Seconds an Undo stays offered after a change is written. Defaults to 6. `0` offers none. */
  undoSeconds?: number;
  /** `detect`: each change carries what it replaces (`previous`), and the route answers a conflict when that moved meanwhile. Defaults to `overwrite`. */
  conflicts?: BlockConflictMode;
}

/** The options of the block as it receives them, with its action targets serialized. */
export interface CalendarPropsSerialized {
  /** Drawn in the toolbar: `toolbar: false` and `toolbar.title: false` hide it. */
  title?: BlockText;
  /** Drawn under the title, and hidden with it. */
  description?: BlockText;
  /** Without it, the calendar holds no event and cannot be edited. */
  source?: CalendarSource;
  /** Defaults to `["month", "week", "day", "list"]`. A string is a view of that type. */
  views?: (CalendarViewType | CalendarView)[];
  /** The id of a view. Defaults to the first view. */
  defaultView?: string;
  /**
   * Applies to every view. The `hiddenDays`, `dayStart` and `dayEnd` of a view
   * win for that view.
   */
  time?: CalendarTime;
  /**
   * Merged with the categories that `source.fetchUrl` answers. The response
   * wins for an id that both declare.
   */
  categories?: CalendarCategory[];
  /**
   * Without `source.saveUrl`, only `fields` and `details.container` apply: the
   * details open to be read.
   */
  editing?: CalendarEditing;
  /** Offered in the details of an event. */
  eventActions?: CalendarEventActionSerialized[];
  /** Drawn in the toolbar: `toolbar: false` hides them. */
  customButtons?: CalendarCustomButtonSerialized[];
  /** Drawn in the toolbar. An event is shown when it meets every filter in use. */
  quickFilters?: CalendarQuickFilter[];
  /** Adds a search over titles, subtitles, places and descriptions, sent as `q`. Defaults to `false`. */
  search?: boolean;
  /** `false` hides the toolbar. Absent, each part follows its own default (see {@link CalendarToolbar}). */
  toolbar?: false | CalendarToolbar;
  /** Defaults to the mini calendar and the categories. `false` hides the sidebar. */
  sidebar?: false | CalendarSidebar;
  /**
   * `fill` takes the height left to the calendar: the last block of a
   * `fillHeight` page, or a container with a height (a drawer, a modal body).
   * Any other value is a CSS length. Defaults to `fill` on a `fillHeight`
   * page and in a drawer or a modal, and to `44rem` elsewhere. `fill` with no
   * height to take is `44rem` too.
   */
  height?: string;
  /**
   * The items and groups are merged with the ones `source.fetchUrl` answers.
   * The response wins for an id that both declare.
   *
   * @experimental
   */
  resources?: CalendarResourcesOptions;
  /**
   * Defaults to asking whether an edit changes the occurrence or its series.
   *
   * @experimental
   */
  recurrence?: CalendarRecurrenceOptions;
  /**
   * Defaults to writing each change at once, with an Undo for 6 seconds. A
   * change of a recurring event gets no Undo.
   *
   * @experimental
   */
  saving?: CalendarSaving;
  /**
   * Opens the form of a new event on a slot that `propose.url` answers, when
   * the page's query carries `propose.param`. Opens nothing for a caller who
   * cannot create events. Defaults to none.
   *
   * @experimental
   */
  propose?: CalendarPropose;
}

const CALENDAR_COMPONENT_NAME = "dms-calendar-block";
const DEFAULT_ICON = "i-ph-calendar-dots";

/**
 * An action on an event, as a page declares it: its target is the target a
 * page writes.
 *
 * `permission` and `permissionId` gate it like a custom row action: a string
 * names one of the calendar's actions (e.g. `"edit"`), an `Action` any
 * component's, and `permissionId` is an absolute id that wins over
 * `permission`. The action is stripped for a caller without it.
 *
 * It only hides the action: the route its target calls must check the
 * permission itself.
 */
export interface CalendarEventAction
  extends Omit<CalendarEventActionSerialized, "target">, PermissionGate {
  target: ActionTarget;
}

/**
 * A button of the toolbar, as a page declares it: its target is the target a
 * page writes.
 *
 * `permission` and `permissionId` gate it like a custom row action: a string
 * names one of the calendar's actions (e.g. `"edit"`), an `Action` any
 * component's, and `permissionId` is an absolute id that wins over
 * `permission`. The button is stripped for a caller without it.
 *
 * It only hides the button: the route its target calls must check the
 * permission itself.
 */
export interface CalendarCustomButton
  extends Omit<CalendarCustomButtonSerialized, "target">, PermissionGate {
  target: ActionTarget;
}

/** The options `Calendar` takes, as a page declares them: the targets of its actions are the targets a page writes. */
export interface CalendarProps
  extends
    BaseComponentProps,
    Omit<CalendarPropsSerialized, "eventActions" | "customButtons"> {
  /** Offered in the details of an event. */
  eventActions?: CalendarEventAction[];
  /** Drawn in the toolbar: `toolbar: false` hides them. */
  customButtons?: CalendarCustomButton[];
}

/** The builder of a `Calendar`. */
export class CalendarBuilder extends ComponentBuilder<CalendarPropsSerialized> {
  /**
   * The action that lets a caller edit the calendar. A caller without it is
   * served no `source.saveUrl`, and the save route guards itself with it:
   * `@AuthUserWithPermission(MyPage.calendar.editAction)`.
   */
  readonly editAction = new Action(
    BLOCK_EDIT_ACTION,
    { title: "$dms.calendar.action_edit", icon: "i-ph-pencil-simple" },
    this,
  );

  constructor() {
    super(CALENDAR_COMPONENT_NAME);
    this._actions[BLOCK_EDIT_ACTION] = this.editAction;
  }
}

/**
 * A calendar of events by month, week, day, list or year, or per resource in
 * columns or on a timeline, moved and resized by dragging, with a sidebar
 * (mini calendar, legend, resources, upcoming events) and the
 * details of an event in a drawer, a modal or a popover. Each change is saved
 * at once through `source.saveUrl`, or kept until the user saves with
 * `saving.mode: "staged"`, with a review of the changes when `saving.review`
 * is on. Only a caller holding the block's `edit` action is served
 * `source.saveUrl`, and the save route guards itself with `editAction`. An
 * event action or custom button naming a `permission` is offered only to a
 * caller holding it. The calendar fills a full page, sits in a boxed page, in
 * a grid column or in a modal, and adapts to the width it is given. `options`
 * is optional so a page under construction may write the bare call
 * `Calendar()`.
 *
 * @example
 * ```typescript
 * Calendar({
 *   title: "Team calendar",
 *   source: { fetchUrl: "/api/team/events", saveUrl: "/api/team/save" },
 *   views: ["week", "month", "list"],
 *   categories: [{ id: "design", label: "Design", color: "info" }],
 * })
 * ```
 *
 * @docsApi
 */
export function Calendar(options?: CalendarProps): CalendarBuilder {
  const { eventActions, customButtons, ...rest } = options ?? {};
  const builder = new CalendarBuilder();
  declareEmbeddedBlocks(
    builder,
    [...(eventActions ?? []), ...(customButtons ?? [])].map((action) =>
      targetBlock(action.target),
    ),
  );
  return attachRealtimeTopicsHook(
    builder
      .options({
        ...rest,
        ...serializeCalendarActions({ eventActions, customButtons }),
      })
      .meta({ name: "Calendar", icon: DEFAULT_ICON })
      .blockFilter(withholdNestedSaveUrlWithoutEdit)
      .blockFilter((permissions, served, permissionId, context) =>
        serveCalendarActions(
          { eventActions, customButtons },
          served,
          permissions,
          permissionId,
          context,
        ),
      ),
    options?.source?.realtimeTopic,
  );
}

/** The options `Calendar` accepts. A key it does not know is refused. */
export const CalendarSchema = buildCalendarSchema({
  viewTypes: CALENDAR_VIEW_TYPES,
  timelineScales: CALENDAR_TIMELINE_SCALES,
  valueFieldKinds: CALENDAR_VALUE_FIELD_KINDS,
  builtInFields: CALENDAR_BUILT_IN_FIELDS,
  sidebarSections: CALENDAR_SIDEBAR_SECTIONS,
});

RegisterBlockType({
  type: "Calendar",
  componentName: CALENDAR_COMPONENT_NAME,
  schema: CalendarSchema,
  meta: {
    name: "Calendar",
    icon: DEFAULT_ICON,
    description:
      "A calendar by month, week, day, list, year, resource or timeline, edited by dragging and saved at once or on demand, with a sidebar and event details.",
    group: "data",
    level: "organism",
    madeOf: [
      "card",
      "segmented",
      "button",
      "badge",
      "input",
      "status",
      "table",
    ],
  },
  sample: CALENDAR_SAMPLE,
});
