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
    title: ui(
      blockTextSchema().optional().describe("Heading drawn in the toolbar."),
      { label: "Title", group: "content", widget: "text" },
    ),
    description: ui(
      blockTextSchema().optional().describe("Small text under the title."),
      { label: "Description", group: "content", widget: "text" },
    ),
    source: ui(
      CalendarSourceSchema.optional().describe(
        "Where the events are read from and where changes are saved. Without a save route, nothing can be edited.",
      ),
      { label: "Data source", group: "data", widget: "json" },
    ),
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
    time: ui(
      CalendarTimeSchema.optional().describe("The zone, week and hours drawn."),
      { label: "Time", group: "appearance", widget: "json" },
    ),
    categories: ui(
      z
        .array(CalendarCategorySchema)
        .optional()
        .describe("The categories of events. The events route can add more."),
      { label: "Categories", group: "data", widget: "json" },
    ),
    editing: ui(
      calendarEditingSchema(constants)
        .optional()
        .describe("How events are created and edited. Needs a save route."),
      { label: "Editing", group: "behavior", widget: "json" },
    ),
    eventActions: ui(
      z
        .array(CalendarEventActionSchema)
        .optional()
        .describe("Buttons in the details of an event, beside Edit."),
      { label: "Event actions", group: "features", widget: "json" },
    ),
    customButtons: ui(
      z
        .array(CalendarCustomButtonSchema)
        .optional()
        .describe("Buttons added to the toolbar, before the create button."),
      { label: "Custom buttons", group: "features", widget: "json" },
    ),
    quickFilters: ui(
      CalendarQuickFiltersSchema.describe("Selects that filter the events."),
      { label: "Quick filters", group: "features", widget: "json" },
    ),
    search: ui(
      z.boolean().optional().describe("Adds a search box. Off by default."),
      { label: "Search", group: "features", widget: "switch" },
    ),
    toolbar: ui(
      z
        .union([z.literal(false), CalendarToolbarSchema])
        .optional()
        .describe("`false` hides the toolbar. Each part has its own default."),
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
    resources: ui(
      CalendarResourcesOptionsSchema.optional().describe(
        "The people, rooms or vehicles events are planned on, for the resources and timeline views. The events route can add more.",
      ),
      { label: "Resources", group: "data", widget: "json" },
    ),
    recurrence: ui(
      CalendarRecurrenceOptionsSchema.optional().describe(
        "What an edit of one occurrence of a recurring event changes. Asks the user by default.",
      ),
      { label: "Recurring events", group: "behavior", widget: "json" },
    ),
    saving: ui(
      CalendarSavingSchema.optional().describe("Defaults to saving at once."),
      { label: "Saving", group: "behavior", widget: "json" },
    ),
    propose: ui(
      CalendarProposeSchema.optional().describe(
        "Opens the form of a new event on a slot that a route proposes, when the page's address holds a given query key.",
      ),
      { label: "Booking mode", group: "features", widget: "json" },
    ),
  }) satisfies BlockOptionsFor<CalendarPropsSerialized>;
}
