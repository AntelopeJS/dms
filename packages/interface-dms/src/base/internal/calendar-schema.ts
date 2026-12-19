import { z } from "zod";
import { type BlockOptionsFor, ui } from "../block-registry";
import type { CalendarPropsSerialized } from "../calendar";
import { blockTextSchema } from "./composed-text";
import { calendarEditingSchema } from "./calendar-form-schema";
import {
  CalendarCategorySchema,
  CalendarCustomButtonSchema,
  CalendarEventActionSchema,
  CalendarProposeSchema,
  CalendarQuickFiltersSchema,
  CalendarRecurrenceOptionsSchema,
  CalendarResourcesOptionsSchema,
  CalendarSavingSchema,
  CalendarSourceSchema,
  CalendarTimeSchema,
  CalendarToolbarSchema,
  calendarSidebarSchema,
} from "./calendar-option-schema";
import type { CalendarSchemaConstants } from "./calendar-values";
import { calendarViewsSchema } from "./calendar-view-schema";

/**
 * The options `Calendar` accepts, every object strict: a key it does not
 * know is refused, and so is an option of one view type on another.
 *
 * @internal
 */
export function buildCalendarSchema(constants: CalendarSchemaConstants) {
  return z.strictObject({
    title: ui(blockTextSchema().optional(), {
      label: "Title",
      group: "content",
      widget: "text",
    }),
    description: ui(blockTextSchema().optional(), {
      label: "Description",
      group: "content",
      widget: "text",
    }),
    source: ui(CalendarSourceSchema.optional(), {
      label: "Data source",
      group: "data",
      widget: "json",
    }),
    views: ui(calendarViewsSchema(constants), {
      label: "Views",
      group: "appearance",
      widget: "json",
    }),
    defaultView: ui(
      z
        .string()
        .optional()
        .describe(
          "The id of the view shown first. Defaults to the first view.",
        ),
      { label: "First view", group: "appearance", widget: "text" },
    ),
    time: ui(CalendarTimeSchema.optional(), {
      label: "Time",
      group: "appearance",
      widget: "json",
    }),
    categories: ui(z.array(CalendarCategorySchema).optional(), {
      label: "Categories",
      group: "data",
      widget: "json",
    }),
    editing: ui(calendarEditingSchema(constants).optional(), {
      label: "Editing",
      group: "behavior",
      widget: "json",
    }),
    eventActions: ui(z.array(CalendarEventActionSchema).optional(), {
      label: "Event actions",
      group: "features",
      widget: "json",
    }),
    customButtons: ui(z.array(CalendarCustomButtonSchema).optional(), {
      label: "Custom buttons",
      group: "features",
      widget: "json",
    }),
    quickFilters: ui(CalendarQuickFiltersSchema, {
      label: "Quick filters",
      group: "features",
      widget: "json",
    }),
    search: ui(z.boolean().optional(), {
      label: "Search",
      group: "features",
      widget: "switch",
    }),
    toolbar: ui(
      z
        .union([z.literal(false), CalendarToolbarSchema])
        .optional()
        .describe("`false` hides the toolbar. Defaults to every part."),
      { label: "Toolbar", group: "features", widget: "json" },
    ),
    sidebar: ui(
      z
        .union([
          z.literal(false),
          calendarSidebarSchema(constants.sidebarSections),
        ])
        .optional()
        .describe(
          "`false` hides the sidebar. Defaults to the mini calendar and the categories.",
        ),
      { label: "Sidebar", group: "features", widget: "json" },
    ),
    height: ui(
      z
        .string()
        .min(1)
        .optional()
        .describe("`fill`, or a CSS length such as 44rem."),
      { label: "Height", group: "appearance", widget: "text" },
    ),
    resources: ui(CalendarResourcesOptionsSchema.optional(), {
      label: "Resources",
      group: "data",
      widget: "json",
    }),
    recurrence: ui(CalendarRecurrenceOptionsSchema.optional(), {
      label: "Recurring events",
      group: "behavior",
      widget: "json",
    }),
    saving: ui(CalendarSavingSchema.optional(), {
      label: "Saving",
      group: "behavior",
      widget: "json",
    }),
    propose: ui(CalendarProposeSchema.optional(), {
      label: "Booking mode",
      group: "features",
      widget: "json",
    }),
  }) satisfies BlockOptionsFor<CalendarPropsSerialized>;
}
