import { z } from "zod";
import {
  type BlockOptionsFor,
  narrowString,
  requiredOpaqueOption,
  ui,
} from "../block-registry";
import {
  AGENDA_FIELD_KINDS,
  AGENDA_SIDEBAR_SECTIONS,
  AGENDA_TIMELINE_SCALES,
  AGENDA_VIEW_TYPES,
  type AgendaCalendar,
  type AgendaColor,
  type AgendaCreate,
  type AgendaDetails,
  type AgendaEventActionSerialized,
  type AgendaEventContent,
  type AgendaFacet,
  type AgendaField,
  type AgendaFieldOption,
  type AgendaLegend,
  type AgendaResource,
  type AgendaResourceGroup,
  type AgendaSidebar,
  type AgendaSlot,
  type AgendaToolbar,
  type AgendaToolbarActionSerialized,
  type AgendaView,
} from "../full-agenda-types";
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

function isAgendaColor(value: string): boolean {
  return (
    TONES.some((tone) => tone === value) ||
    CSS_COLOR_PREFIXES.some((prefix) => value.startsWith(prefix))
  );
}

/**
 * The schema of an {@link AgendaColor}: a tone, or a CSS colour written as a
 * hex, `rgb(`, `hsl(`, `oklch(` or `var(--`.
 *
 * @internal
 */
export const agendaColor = () =>
  narrowString<AgendaColor>().refine(
    isAgendaColor,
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

const AgendaFieldOptionSchema = z.object({
  value: ui(z.string(), { label: "Value" }),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  icon: ui(z.string().optional(), { label: "Icon", widget: "icon" }),
}) satisfies BlockOptionsFor<AgendaFieldOption>;

/** @internal */
export const AgendaCalendarSchema = z.object({
  id: ui(
    z.string().min(1).describe("The key that events name the calendar by."),
    { label: "Key" },
  ),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  color: ui(agendaColor().optional(), { label: "Colour", widget: "color" }),
  icon: ui(z.string().optional(), { label: "Icon", widget: "icon" }),
  editable: ui(z.boolean().optional(), {
    label: "Editable",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<AgendaCalendar>;

/** @internal */
export const AgendaViewSchema = z.object({
  id: ui(z.string().min(1).optional(), { label: "Key" }),
  type: ui(z.enum(AGENDA_VIEW_TYPES), { label: "Type", widget: "select" }),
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
  scale: ui(z.enum(AGENDA_TIMELINE_SCALES).optional(), {
    label: "Timeline column",
    widget: "segmented",
  }),
  resourcesAtOnce: ui(z.number().int().min(1).optional(), {
    label: "Resources at once",
    widget: "number",
    min: 1,
  }),
}) satisfies BlockOptionsFor<AgendaView>;

/** @internal */
export const AgendaSlotSchema = z
  .object({
    id: ui(z.string().min(1), { label: "Key" }),
    label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
    start: ui(timeOfDay, { label: "Starts at", widget: "text" }),
    end: ui(timeOfDay, { label: "Ends at", widget: "text" }),
  })
  .refine((slot) => slot.start < slot.end, {
    message: "A slot ends after it starts",
    path: ["end"],
  }) satisfies BlockOptionsFor<AgendaSlot>;

/** @internal */
export const AgendaResourceGroupSchema = z.object({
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
}) satisfies BlockOptionsFor<AgendaResourceGroup>;

/** @internal */
export const AgendaResourceSchema = z.object({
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
}) satisfies BlockOptionsFor<AgendaResource>;

/** @internal */
export const AgendaCreateSchema = z.object({
  trigger: ui(z.enum(["click", "doubleClick", "drag"]).optional(), {
    label: "Trigger",
    widget: "segmented",
  }),
  buttonLabel: ui(blockTextSchema().optional(), {
    label: "Button label",
    widget: "text",
  }),
}) satisfies BlockOptionsFor<AgendaCreate>;

/** @internal */
export const AgendaDetailsSchema = z.object({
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
}) satisfies BlockOptionsFor<AgendaDetails>;

/** @internal */
export const AgendaFieldSchema = z.object({
  id: ui(
    z
      .string()
      .min(1)
      .describe("A built-in field, or a key of the event's data."),
    { label: "Key" },
  ),
  label: ui(blockTextSchema().optional(), { label: "Label", widget: "text" }),
  kind: ui(z.enum(AGENDA_FIELD_KINDS).optional(), {
    label: "Kind",
    widget: "select",
  }),
  options: ui(z.array(AgendaFieldOptionSchema).optional(), {
    label: "Choices",
    widget: "json",
  }),
  required: ui(z.boolean().optional(), {
    label: "Required",
    widget: "switch",
  }),
  placeholder: ui(blockTextSchema().optional(), {
    label: "Placeholder",
    widget: "text",
  }),
}) satisfies BlockOptionsFor<AgendaField>;

/** @internal */
export const AgendaEventActionSchema = z.object({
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
}) satisfies BlockOptionsFor<AgendaEventActionSerialized>;

/** @internal */
export const AgendaToolbarActionSchema = z.object({
  id: ui(z.string().min(1), { label: "Key" }),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  icon: ui(z.string().optional(), { label: "Icon", widget: "icon" }),
  target: ui(requiredOpaqueOption<ActionTargetSerialized>(), {
    label: "Target",
    widget: "json",
  }),
}) satisfies BlockOptionsFor<AgendaToolbarActionSerialized>;

/** @internal */
export const AgendaFacetSchema = z.object({
  id: ui(z.string().min(1), { label: "Key" }),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  field: ui(
    z.string().min(1).describe("An event field, or a key of the event's data."),
    { label: "Field" },
  ),
  options: ui(z.array(AgendaFieldOptionSchema), {
    label: "Choices",
    widget: "json",
  }),
  multiple: ui(z.boolean().optional(), {
    label: "Several choices",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<AgendaFacet>;

/** @internal */
export const AgendaToolbarSchema = z.object({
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
}) satisfies BlockOptionsFor<AgendaToolbar>;

/** @internal */
export const AgendaSidebarSchema = z.object({
  position: ui(z.enum(["left", "right"]).optional(), {
    label: "Position",
    widget: "segmented",
  }),
  width: ui(z.number().int().min(1).optional(), {
    label: "Width (px)",
    widget: "number",
    min: 1,
  }),
  sections: ui(z.array(z.enum(AGENDA_SIDEBAR_SECTIONS)).optional(), {
    label: "Sections",
    widget: "json",
  }),
  tip: ui(blockTextSchema().optional(), { label: "Tip", widget: "text" }),
}) satisfies BlockOptionsFor<AgendaSidebar>;

/** @internal */
export const AgendaLegendSchema = z.object({
  title: ui(blockTextSchema().optional(), { label: "Title", widget: "text" }),
  toggles: ui(z.boolean().optional(), {
    label: "Show or hide a calendar",
    widget: "switch",
  }),
  counts: ui(z.boolean().optional(), {
    label: "Event counts",
    widget: "switch",
  }),
}) satisfies BlockOptionsFor<AgendaLegend>;

/** @internal */
export const AgendaEventContentSchema = z.object({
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
}) satisfies BlockOptionsFor<AgendaEventContent>;
