import { z } from "zod";
import {
  type BlockOptionsFor,
  requiredOpaqueOption,
  ui,
} from "../block-registry";
import type {
  CalendarCategory,
  CalendarCustomButtonSerialized,
  CalendarEventActionSerialized,
  CalendarPropose,
  CalendarQuickFilter,
  CalendarRecurrenceOptions,
  CalendarResource,
  CalendarResourceGroup,
  CalendarResourcesOptions,
  CalendarSaving,
  CalendarSidebar,
  CalendarSlot,
  CalendarSource,
  CalendarTime,
  CalendarToolbar,
} from "../calendar";
import { blockRealtimeTopicOption } from "../display";
import type { ActionTargetSerialized } from "../types/action-target";
import { TONES } from "../types/tone";
import { blockTextSchema } from "./composed-text";
import { toneEnum } from "./display";
import { CalendarFieldOptionSchema } from "./calendar-form-schema";
import { FieldConditionSchema } from "./field-condition-schema";
import {
  type CalendarSchemaConstants,
  calendarColor,
  isTimeZone,
  timeOfDay,
  weekday,
} from "./calendar-values";

/** @internal */
export const CalendarCategorySchema = z.strictObject({
  id: ui(
    z.string().min(1).describe("The key that events name the category by."),
    { label: "Key" },
  ),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  color: ui(calendarColor().optional(), { label: "Colour", widget: "color" }),
  icon: ui(z.string().optional(), { label: "Icon", widget: "icon" }),
  editable: ui(z.boolean().optional(), {
    label: "Editable",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<CalendarCategory>;

const CalendarSlotSchema = z
  .strictObject({
    id: ui(z.string().min(1), { label: "Key" }),
    label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
    start: ui(timeOfDay, { label: "Starts at", widget: "text" }),
    end: ui(timeOfDay, { label: "Ends at", widget: "text" }),
  })
  .refine((slot) => slot.start < slot.end, {
    message: "A slot ends after it starts",
    path: ["end"],
  }) satisfies BlockOptionsFor<CalendarSlot>;

const CalendarResourceGroupSchema = z.strictObject({
  id: ui(
    z.string().min(1).describe("The key that resources name the group by."),
    { label: "Key" },
  ),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  description: ui(blockTextSchema().optional(), {
    label: "Description",
    widget: "text",
  }),
  collapsed: ui(z.boolean().optional(), {
    label: "Starts folded",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<CalendarResourceGroup>;

const CalendarResourceSchema = z.strictObject({
  id: ui(
    z.string().min(1).describe("The key that events name the resource by."),
    { label: "Key" },
  ),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  description: ui(blockTextSchema().optional(), {
    label: "Description",
    widget: "text",
  }),
  group: ui(z.string().min(1).optional(), { label: "Group" }),
  editable: ui(z.boolean().optional(), {
    label: "Editable",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<CalendarResource>;

/** @internal */
export const CalendarEventActionSchema = z.strictObject({
  id: ui(z.string().min(1), { label: "Key" }),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  icon: ui(z.string().optional(), { label: "Icon", widget: "icon" }),
  tone: ui(toneEnum(TONES).optional(), { label: "Tone", widget: "select" }),
  target: ui(requiredOpaqueOption<ActionTargetSerialized>(), {
    label: "Target",
    widget: "json",
  }),
  visibleWhen: ui(
    FieldConditionSchema.optional().describe(
      'A condition on the fields of the event: { "field": "status", "in": ["booked"] }, a comparison (greater, atLeast, less, atMost), empty or filled in place of "in", or conditions under all, any or not.',
    ),
    { label: "Offered when", widget: "json" },
  ),
  shortcut: ui(
    z
      .string()
      .regex(/^[A-Za-z]$/, "One letter")
      .optional()
      .describe(
        "One letter: Shift and that letter runs the action on the focused event, where the action is offered.",
      ),
    { label: "Shortcut", widget: "text" },
  ),
  permission: ui(
    z.string().optional().describe("An action of this calendar, by name."),
    { label: "Action", advanced: true },
  ),
  permissionId: ui(z.string().optional(), {
    label: "Permission",
    widget: "permission",
  }),
}) satisfies BlockOptionsFor<CalendarEventActionSerialized>;

/** @internal */
export const CalendarCustomButtonSchema = z.strictObject({
  id: ui(z.string().min(1), { label: "Key" }),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  icon: ui(z.string().optional(), { label: "Icon", widget: "icon" }),
  target: ui(requiredOpaqueOption<ActionTargetSerialized>(), {
    label: "Target",
    widget: "json",
  }),
  permission: ui(
    z.string().optional().describe("An action of this calendar, by name."),
    { label: "Action", advanced: true },
  ),
  permissionId: ui(z.string().optional(), {
    label: "Permission",
    widget: "permission",
  }),
}) satisfies BlockOptionsFor<CalendarCustomButtonSerialized>;

const CalendarQuickFilterSchema = z.strictObject({
  field: ui(
    z.string().min(1).describe("An event field, or a key of the event's data."),
    { label: "Field" },
  ),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  icon: ui(z.string().optional(), { label: "Icon", widget: "icon" }),
  allLabel: ui(blockTextSchema().optional(), {
    label: "Label of the entry that clears it",
    widget: "text",
  }),
  options: ui(z.array(CalendarFieldOptionSchema), {
    label: "Choices",
    widget: "json",
  }),
  multiple: ui(z.boolean().optional(), {
    label: "Several choices",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<CalendarQuickFilter>;

/**
 * The quick filters, no two of them reading one field: the field names the parameter the values are sent as.
 *
 * @internal
 */
export const CalendarQuickFiltersSchema = z
  .array(CalendarQuickFilterSchema)
  .optional()
  .refine(
    (filters) =>
      filters === undefined ||
      new Set(filters.map((filter) => filter.field)).size === filters.length,
    "Two quick filters cannot read the same field",
  );

/** @internal */
export const CalendarToolbarSchema = z.strictObject({
  title: ui(z.boolean().optional(), { label: "Title", widget: "switch" }),
  today: ui(z.boolean().optional(), { label: "Today", widget: "switch" }),
  navigation: ui(z.boolean().optional(), {
    label: "Navigation",
    widget: "switch",
  }),
  viewSwitcher: ui(z.boolean().optional(), {
    label: "View switcher",
    widget: "switch",
  }),
  datePicker: ui(z.boolean().optional(), {
    label: "Date picker",
    widget: "switch",
  }),
  refresh: ui(z.boolean().optional(), { label: "Refresh", widget: "switch" }),
  exportIcs: ui(z.boolean().optional(), {
    label: "Export as .ics",
    widget: "switch",
  }),
  print: ui(z.boolean().optional(), { label: "Print", widget: "switch" }),
}) satisfies BlockOptionsFor<CalendarToolbar>;

/** @internal */
export function calendarSidebarSchema(
  sections: CalendarSchemaConstants["sidebarSections"],
) {
  return z.strictObject({
    position: ui(z.enum(["left", "right"]).optional(), {
      label: "Position",
      widget: "segmented",
    }),
    sections: ui(z.array(z.enum(sections)).optional(), {
      label: "Sections",
      widget: "json",
    }),
  }) satisfies BlockOptionsFor<CalendarSidebar>;
}

/** @internal */
export const CalendarProposeSchema = z.strictObject({
  param: ui(
    z
      .string()
      .min(1)
      .describe("The key of the page's query that asks for a proposal."),
    { label: "Query key" },
  ),
  url: ui(
    z
      .string()
      .min(1)
      .describe(
        "Read with the key and its value, and `tz`: answers the slot to book.",
      ),
    { label: "Proposal route", widget: "url" },
  ),
}) satisfies BlockOptionsFor<CalendarPropose>;

/** @internal */
export const CalendarSourceSchema = z.strictObject({
  fetchUrl: ui(
    z.string().optional().describe("Where the events are read from."),
    { label: "Events route", widget: "dataSource" },
  ),
  saveUrl: ui(
    z
      .string()
      .optional()
      .describe(
        "Where changes are written. Without it, nothing can be edited.",
      ),
    { label: "Save route", widget: "url" },
  ),
  realtimeTopic: blockRealtimeTopicOption(),
}) satisfies BlockOptionsFor<CalendarSource>;

/** @internal */
export const CalendarTimeSchema = z.strictObject({
  zone: ui(
    z
      .string()
      .refine(isTimeZone, "An IANA time zone, as Europe/Brussels")
      .optional()
      .describe("An IANA time zone. Defaults to the time zone of the reader."),
    { label: "Time zone", widget: "text" },
  ),
  weekStartsOn: ui(
    z
      .union([z.literal(0), z.literal(1), z.literal(6)])
      .optional()
      .describe(
        "0 is Sunday, 1 is Monday and 6 is Saturday. Defaults to the regional preference of the reader.",
      ),
    { label: "Week starts on", widget: "json" },
  ),
  hiddenDays: ui(
    z
      .array(weekday)
      .optional()
      .describe("Days of the week left out of every view, 0 being Sunday."),
    { label: "Hidden days", widget: "json" },
  ),
  dayStart: ui(
    timeOfDay
      .optional()
      .describe("First hour of time grids. Defaults to 00:00."),
    { label: "Day starts at", widget: "text" },
  ),
  dayEnd: ui(
    timeOfDay
      .optional()
      .describe("Last hour of time grids. Defaults to 24:00."),
    { label: "Day ends at", widget: "text" },
  ),
  weekNumbers: ui(z.boolean().optional(), {
    label: "Week numbers",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<CalendarTime>;

/** @internal */
export const CalendarResourcesOptionsSchema = z.strictObject({
  items: ui(
    z
      .array(CalendarResourceSchema)
      .optional()
      .describe(
        "The columns of a resources view and the rows of a timeline, in the order drawn.",
      ),
    { label: "Resources", widget: "json" },
  ),
  groups: ui(z.array(CalendarResourceGroupSchema).optional(), {
    label: "Resource groups",
    widget: "json",
  }),
  slots: ui(
    z
      .array(CalendarSlotSchema)
      .optional()
      .describe("The named parts of the day of a timeline by slot."),
    { label: "Named slots", widget: "json" },
  ),
}) satisfies BlockOptionsFor<CalendarResourcesOptions>;

/** @internal */
export const CalendarRecurrenceOptionsSchema = z.strictObject({
  edit: ui(
    z
      .enum(["ask", "occurrence", "series"])
      .optional()
      .describe(
        "Which part of a recurring event an edit applies to. Defaults to `ask`.",
      ),
    { label: "Editing a recurring event", widget: "segmented" },
  ),
}) satisfies BlockOptionsFor<CalendarRecurrenceOptions>;

/** @internal */
export const CalendarSavingSchema = z.strictObject({
  mode: ui(z.enum(["immediate", "staged"]).optional(), {
    label: "Save",
    widget: "segmented",
    valueLabels: { immediate: "At once", staged: "When the user saves" },
  }),
  review: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Lists the changes for the user to check before they are saved.",
      ),
    { label: "Review changes", widget: "switch" },
  ),
  undoSeconds: ui(
    z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(
        "Seconds an Undo stays offered after a change is written. Defaults to 6. 0 offers none.",
      ),
    { label: "Undo window (s)", widget: "number", min: 0 },
  ),
  conflicts: ui(
    z
      .enum(["overwrite", "detect"])
      .optional()
      .describe(
        "`detect` makes the save route answer a change made over an event that moved meanwhile. Defaults to `overwrite`.",
      ),
    { label: "Conflicts", widget: "segmented" },
  ),
}) satisfies BlockOptionsFor<CalendarSaving>;
