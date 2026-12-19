import { z } from "zod";
import {
  type BlockOptionsFor,
  narrowString,
  requiredOpaqueOption,
  ui,
} from "../block-registry";
import {
  CALENDAR_BUILT_IN_FIELDS,
  CALENDAR_SIDEBAR_SECTIONS,
  CALENDAR_TIMELINE_SCALES,
  CALENDAR_VALUE_FIELD_KINDS,
  CALENDAR_VIEW_TYPES,
  type CalendarCategory,
  type CalendarColor,
  type CalendarCreate,
  type CalendarDetails,
  type CalendarEventActionSerialized,
  type CalendarEventContent,
  type CalendarFacet,
  type CalendarField,
  type CalendarFieldOption,
  type CalendarLegend,
  type CalendarPropose,
  type CalendarRelation,
  type CalendarRelationField,
  type CalendarResource,
  type CalendarResourceGroup,
  type CalendarSidebar,
  type CalendarSlot,
  type CalendarToolbar,
  type CalendarToolbarActionSerialized,
  type CalendarValueField,
  type CalendarValueFieldKind,
  type CalendarView,
} from "../calendar-types";
import type { ActionTargetSerialized } from "../types/action-target";
import { TONES } from "../types/tone";
import { blockTextSchema } from "./composed-text";
import { toneEnum } from "./display";

/**
 * A time of day, `HH:MM`, up to `24:00`.
 *
 * @internal
 */
export const timeOfDay = z
  .string()
  .regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, "A time of day, HH:MM");

/**
 * A day of the week, 0 being Sunday.
 *
 * @internal
 */
export const weekday = z.number().int().min(0).max(6);

const CSS_COLOR_PREFIXES = ["#", "rgb(", "hsl(", "oklch(", "var(--"];

function isCalendarColor(value: string): boolean {
  return (
    TONES.some((tone) => tone === value) ||
    CSS_COLOR_PREFIXES.some((prefix) => value.startsWith(prefix))
  );
}

/**
 * The schema of an {@link CalendarColor}: a tone, or a CSS colour written as a
 * hex, `rgb(`, `hsl(`, `oklch(` or `var(--`.
 *
 * @internal
 */
export const calendarColor = () =>
  narrowString<CalendarColor>().refine(
    isCalendarColor,
    "A tone, or a CSS colour: a hex, rgb(), hsl(), oklch() or var(--name)",
  );

/**
 * Whether `value` names an IANA time zone that the runtime knows.
 *
 * @internal
 */
export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const fieldCondition = z.object({
  field: z.string().describe("The field of the event that is compared."),
  in: z.array(z.unknown()).describe("The values that make the condition hold."),
});

const CalendarFieldOptionSchema = z.object({
  value: ui(z.string(), { label: "Value" }),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  icon: ui(z.string().optional(), { label: "Icon", widget: "icon" }),
}) satisfies BlockOptionsFor<CalendarFieldOption>;

/** @internal */
export const CalendarCategorySchema = z.object({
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

/** @internal */
export const CalendarViewSchema = z.object({
  id: ui(z.string().min(1).optional(), { label: "Key" }),
  type: ui(z.enum(CALENDAR_VIEW_TYPES), { label: "Type", widget: "select" }),
  label: ui(blockTextSchema().optional(), { label: "Label", widget: "text" }),
  duration: ui(z.number().int().min(1).optional(), {
    label: "Days spanned",
    widget: "number",
    min: 1,
  }),
  hiddenDays: ui(z.array(weekday).optional(), {
    label: "Hidden days",
    widget: "json",
  }),
  dayStart: ui(timeOfDay.optional(), {
    label: "Day starts at",
    widget: "text",
  }),
  dayEnd: ui(timeOfDay.optional(), { label: "Day ends at", widget: "text" }),
  slotMinutes: ui(z.number().int().min(5).max(240).optional(), {
    label: "Grid line every (min)",
    widget: "number",
    min: 5,
  }),
  scale: ui(z.enum(CALENDAR_TIMELINE_SCALES).optional(), {
    label: "Timeline column",
    widget: "segmented",
  }),
  resourcesAtOnce: ui(z.number().int().min(1).optional(), {
    label: "Resources at once",
    widget: "number",
    min: 1,
  }),
}) satisfies BlockOptionsFor<CalendarView>;

/** @internal */
export const CalendarSlotSchema = z
  .object({
    id: ui(z.string().min(1), { label: "Key" }),
    label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
    start: ui(timeOfDay, { label: "Starts at", widget: "text" }),
    end: ui(timeOfDay, { label: "Ends at", widget: "text" }),
  })
  .refine((slot) => slot.start < slot.end, {
    message: "A slot ends after it starts",
    path: ["end"],
  }) satisfies BlockOptionsFor<CalendarSlot>;

/** @internal */
export const CalendarResourceGroupSchema = z.object({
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

/** @internal */
export const CalendarResourceSchema = z.object({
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
export const CalendarCreateSchema = z.object({
  trigger: ui(z.enum(["click", "doubleClick", "drag"]).optional(), {
    label: "Trigger",
    widget: "segmented",
  }),
  buttonLabel: ui(blockTextSchema().optional(), {
    label: "Button label",
    widget: "text",
  }),
}) satisfies BlockOptionsFor<CalendarCreate>;

/** @internal */
export const CalendarDetailsSchema = z.object({
  container: ui(z.enum(["drawer", "modal", "popover"]).optional(), {
    label: "Container",
    widget: "segmented",
  }),
  editDirectly: ui(z.boolean().optional(), {
    label: "Open the form at once",
    widget: "switch",
  }),
  size: ui(z.enum(["sm", "md", "lg"]).optional(), {
    label: "Drawer width",
    widget: "segmented",
  }),
}) satisfies BlockOptionsFor<CalendarDetails>;

const CalendarRelationSchema = z.object({
  searchUrl: ui(
    z
      .string()
      .min(1)
      .describe(
        "A relation picker's route: read with `?search=<text>` answering `{ results, total }`, and with `?ids=` for the record already chosen.",
      ),
    { label: "Search route", widget: "url" },
  ),
  keyMapping: ui(
    z
      .object({
        label: z.string().min(1).optional(),
        value: z.string().min(1).optional(),
      })
      .optional()
      .describe(
        "The keys of a result that hold its label and its value. Default to `label` and `value`.",
      ),
    { label: "Result keys", widget: "json" },
  ),
}) satisfies BlockOptionsFor<CalendarRelation>;

const calendarFieldId = () =>
  ui(
    z
      .string()
      .min(1)
      .describe("A built-in field, or a key of the event's data."),
    { label: "Key" },
  );

const calendarFieldLabel = () =>
  ui(blockTextSchema().optional(), { label: "Label", widget: "text" });

const calendarFieldRequired = () =>
  ui(z.boolean().optional(), { label: "Required", widget: "switch" });

const calendarFieldPlaceholder = () =>
  ui(blockTextSchema().optional(), {
    label: "Placeholder",
    widget: "text",
  });

/** The one kind each built-in field that holds a typed value accepts. */
const BUILT_IN_HELD_KIND: ReadonlyMap<
  string,
  { kind: CalendarValueFieldKind; holds: string }
> = new Map([
  ["start", { kind: "datetime", holds: "a moment" }],
  ["end", { kind: "datetime", holds: "a moment" }],
  ["allDay", { kind: "boolean", holds: "a flag" }],
  ["resourceIds", { kind: "select", holds: "a list of ids" }],
  ["categoryId", { kind: "select", holds: "one id" }],
]);

const CalendarValueFieldSchema = z
  .object({
    id: calendarFieldId(),
    label: calendarFieldLabel(),
    kind: ui(z.enum(CALENDAR_VALUE_FIELD_KINDS).optional(), {
      label: "Kind",
      widget: "select",
    }),
    options: ui(z.array(CalendarFieldOptionSchema).optional(), {
      label: "Choices",
      widget: "json",
    }),
    required: calendarFieldRequired(),
    placeholder: calendarFieldPlaceholder(),
  })
  .superRefine((field, context) => {
    const held = BUILT_IN_HELD_KIND.get(field.id);
    if (
      held === undefined ||
      field.kind === undefined ||
      field.kind === held.kind
    )
      return;
    context.addIssue({
      code: "custom",
      message: `The built-in \`${field.id}\` field holds ${held.holds}: its kind is \`${held.kind}\`, not \`${field.kind}\`. Leave the kind out`,
      path: ["kind"],
    });
  }) satisfies BlockOptionsFor<CalendarValueField>;

const CalendarRelationFieldSchema = z
  .object({
    id: calendarFieldId(),
    label: calendarFieldLabel(),
    kind: ui(z.literal("relation"), { label: "Kind", widget: "select" }),
    relation: ui(CalendarRelationSchema, { label: "Records", widget: "json" }),
    required: calendarFieldRequired(),
    placeholder: calendarFieldPlaceholder(),
  })
  .refine((field) => !CALENDAR_BUILT_IN_FIELDS.some((id) => id === field.id), {
    message:
      "A relation field keeps its record in the data of the event: its key is not a built-in field",
    path: ["id"],
  }) satisfies BlockOptionsFor<CalendarRelationField>;

/**
 * A field of the details form: a field that holds a value, or a `relation`
 * field that names where its records are.
 *
 * @internal
 */
export const CalendarFieldSchema = z.union([
  CalendarValueFieldSchema,
  CalendarRelationFieldSchema,
]) satisfies BlockOptionsFor<CalendarField>;

/** @internal */
export const CalendarEventActionSchema = z.object({
  id: ui(z.string().min(1), { label: "Key" }),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  icon: ui(z.string().optional(), { label: "Icon", widget: "icon" }),
  tone: ui(toneEnum(TONES).optional(), { label: "Tone", widget: "select" }),
  target: ui(requiredOpaqueOption<ActionTargetSerialized>(), {
    label: "Target",
    widget: "json",
  }),
  visibleWhen: ui(fieldCondition.optional(), {
    label: "Offered when",
    widget: "json",
  }),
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
export const CalendarToolbarActionSchema = z.object({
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
}) satisfies BlockOptionsFor<CalendarToolbarActionSerialized>;

/** @internal */
export const CalendarFacetSchema = z.object({
  id: ui(z.string().min(1), { label: "Key" }),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  field: ui(
    z.string().min(1).describe("An event field, or a key of the event's data."),
    { label: "Field" },
  ),
  options: ui(z.array(CalendarFieldOptionSchema), {
    label: "Choices",
    widget: "json",
  }),
  multiple: ui(z.boolean().optional(), {
    label: "Several choices",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<CalendarFacet>;

/** @internal */
export const CalendarToolbarSchema = z.object({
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
export const CalendarProposeSchema = z.object({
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
export const CalendarSidebarSchema = z.object({
  position: ui(z.enum(["left", "right"]).optional(), {
    label: "Position",
    widget: "segmented",
  }),
  width: ui(z.number().int().min(1).optional(), {
    label: "Width (px)",
    widget: "number",
    min: 1,
  }),
  sections: ui(z.array(z.enum(CALENDAR_SIDEBAR_SECTIONS)).optional(), {
    label: "Sections",
    widget: "json",
  }),
  tip: ui(blockTextSchema().optional(), { label: "Tip", widget: "text" }),
}) satisfies BlockOptionsFor<CalendarSidebar>;

/** @internal */
export const CalendarLegendSchema = z.object({
  title: ui(blockTextSchema().optional(), { label: "Title", widget: "text" }),
  toggles: ui(z.boolean().optional(), {
    label: "Show or hide a category",
    widget: "switch",
  }),
  counts: ui(z.boolean().optional(), {
    label: "Event counts",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<CalendarLegend>;

/** @internal */
export const CalendarEventContentSchema = z.object({
  time: ui(z.boolean().optional(), { label: "Time", widget: "switch" }),
  subtitle: ui(z.boolean().optional(), { label: "Subtitle", widget: "switch" }),
  location: ui(z.boolean().optional(), { label: "Place", widget: "switch" }),
  icon: ui(z.boolean().optional(), { label: "Icon", widget: "switch" }),
  badges: ui(z.boolean().optional(), { label: "Badges", widget: "switch" }),
  avatar: ui(z.boolean().optional(), { label: "Avatar", widget: "switch" }),
  description: ui(z.boolean().optional(), {
    label: "Description",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<CalendarEventContent>;
