import { FEATURE_AREAS, type PlaygroundFeature } from "./types";

const AREA = FEATURE_AREAS.calendar;
const ROOT = "/calendar";

const PAGES = {
  team: `${ROOT}/calendar-team`,
  boxed: `${ROOT}/calendar-boxed`,
  embedded: `${ROOT}/calendar-embedded`,
  planning: `${ROOT}/calendar-planning`,
  roster: `${ROOT}/calendar-roster`,
  leave: `${ROOT}/calendar-leave`,
  bookings: `${ROOT}/calendar-bookings`,
};

function feature(name: string, api: string, demo: string): PlaygroundFeature {
  return { area: AREA, feature: name, api, demo };
}

/** The Calendar block's features, page by page. */
export const CALENDAR_FEATURES: PlaygroundFeature[] = [
  feature(
    "A calendar filling a full page",
    "DefaultLayout({ fullWidth: true, fillHeight: true }), height: fill",
    PAGES.team,
  ),
  feature(
    "Month, week, day and list views",
    'views: ["month", "week", "day", "list"]',
    PAGES.team,
  ),
  feature(
    "Events dragged and resized, saved at once, with an undo",
    "source.saveUrl, saving.undoSeconds",
    PAGES.team,
  ),
  feature(
    "A click on an empty slot creates an event",
    'editing.create: { trigger: "click" }',
    PAGES.team,
  ),
  feature(
    "Event details in a drawer",
    'editing.details: { container: "drawer" }',
    PAGES.team,
  ),
  feature(
    "A recurring event, an occurrence or the series edited",
    'events[].recurrence, recurrence: { edit: "ask" }',
    PAGES.team,
  ),
  feature(
    "A series kept at its wall clock in its own zone",
    'events[].recurrence.timeZone: "Europe/Brussels"',
    PAGES.team,
  ),
  feature(
    "Sidebar: mini calendar, legend with toggles and counts, upcoming events",
    "sidebar: { sections }, categories",
    PAGES.team,
  ),
  feature(
    "Search on the server, ICS export",
    "search (q), toolbar.exportIcs",
    PAGES.team,
  ),
  feature(
    "Conflicts detected on events changed meanwhile",
    'saving: { conflicts: "detect" }, CalendarChange.revision, conflicts[{ current }], overwrite',
    PAGES.team,
  ),
  feature(
    "A refusal shown under the field it is about",
    "errors[{ index, message, field, retryable }]",
    PAGES.team,
  ),
  feature(
    "Other tabs read the events again after a save",
    "source.realtimeTopic + PublishMessage in the save route",
    PAGES.team,
  ),
  feature(
    "A calendar in a fixed time zone",
    'time: { zone: "Europe/Brussels" }',
    PAGES.team,
  ),
  feature(
    "A calendar in a boxed page, the sidebar on the right",
    'DefaultLayout({ fullWidth: false }), sidebar: { position: "right" }',
    PAGES.boxed,
  ),
  feature(
    "Details in a drawer, the form at once",
    "editing.details: { editDirectly: true }",
    PAGES.boxed,
  ),
  feature(
    "Toolbar quick filters filtered on the server",
    "quickFilters [{ field, label, options }] (quickFilter_<field>=a,b)",
    PAGES.boxed,
  ),
  feature(
    "Actions on an event and in the toolbar",
    "eventActions [{ target, visibleWhen, permission }], customButtons",
    PAGES.boxed,
  ),
  feature("Week numbers", "time: { weekNumbers: true }", PAGES.boxed),
  feature(
    "A view of three days, a week without Sunday",
    'views: [{ type: "days", days: 3 }], time: { hiddenDays: [0] }',
    PAGES.boxed,
  ),
  feature(
    "A calendar in a narrow grid column",
    "Grid › GridRow, Calendar in a column",
    PAGES.embedded,
  ),
  feature(
    "A calendar in a modal and in a drawer",
    'target: { type: "modal" | "drawer", component: Calendar(…) }',
    PAGES.embedded,
  ),
  feature("A calendar without a toolbar", "toolbar: false", PAGES.embedded),
  feature(
    "A read-only calendar from a route",
    "Calendar({ source: { fetchUrl } }) without source.saveUrl",
    PAGES.embedded,
  ),
  feature(
    "A timeline by slot: a row per person, a column per slot of the day",
    'views: [{ type: "timeline", scale: "slot", days: 7 }], resources: { slots }',
    PAGES.planning,
  ),
  feature(
    "A task that outlasts the day runs on into the next day's first slots",
    "resources.slots, events[].start / end across two days",
    PAGES.planning,
  ),
  feature(
    "People in groups by trade, declared in the options",
    "resources: { items: [{ id, label, description, group }], groups }",
    PAGES.planning,
  ),
  feature(
    "A one-day view with a column per person, three at once",
    'views: [{ type: "resources", resourcesAtOnce: 3 }]',
    PAGES.planning,
  ),
  feature(
    "The sidebar lists the people and picks the ones shown",
    'sidebar: { sections: ["resources"] }',
    PAGES.planning,
  ),
  feature(
    "A task moved across people, a double booking refused",
    "CalendarEventPatch.resourceIds, errors[{ index, message }]",
    PAGES.planning,
  ),
  feature(
    "The form assigns a task to people",
    'editing.fields: [{ id: "resourceIds" }]',
    PAGES.planning,
  ),
  feature(
    "A timeline by day over three weeks, opening on the current weeks",
    'views: [{ type: "timeline", scale: "day", days: 21 }]',
    PAGES.roster,
  ),
  feature(
    "People and stores served by the events route, a store folded",
    "CalendarData.resources, resourceGroups[{ collapsed }]",
    PAGES.roster,
  ),
  feature(
    "A store whose rows are read-only",
    "resources.items[{ editable: false }]",
    PAGES.roster,
  ),
  feature(
    "Shifts titled by their hours, absences over several days",
    "timed events, allDay events with start and end days",
    PAGES.roster,
  ),
  feature(
    "A legend above the views, no sidebar",
    "sidebar: false, categories",
    PAGES.roster,
  ),
  feature(
    "A read-only calendar with its details in a popover",
    'editing: { create: false, details: { container: "popover" } }',
    PAGES.roster,
  ),
  feature(
    "A year planner: a row per month, a cell per day",
    'views: ["year", "month", "list"]',
    PAGES.leave,
  ),
  feature(
    "Changes kept until the user saves, with a save bar, Ctrl+S and an undo",
    'saving: { mode: "staged", undoSeconds }',
    PAGES.leave,
  ),
  feature(
    "A review of each change, before and after, before it is saved",
    "saving: { review: true }",
    PAGES.leave,
  ),
  feature(
    "A leave drafted by dragging across empty days",
    'editing.create: { trigger: "drag" }',
    PAGES.leave,
  ),
  feature(
    "A refusal listed in the review, an overlapping leave of one person",
    "errors[{ index, message, field }] on a request of several changes",
    PAGES.leave,
  ),
  feature(
    "A link proposes a slot: the form of a new event opens on it, filled in",
    "propose: { param, url }, CalendarProposal, customButtons linking to ?plan=next",
    PAGES.bookings,
  ),
  feature(
    "A proposal route with nothing to propose answers its message",
    "propose.url answering a 404 with { message }",
    PAGES.bookings,
  ),
  feature(
    "A field picks a record of another source, searched as you type",
    'editing.fields: [{ kind: "relation", relation: { searchUrl, keyMapping } }]',
    PAGES.bookings,
  ),
  feature(
    "The details name the related record, not its id",
    "relation.searchUrl read with ?ids=, relation.keyMapping.value as idKey",
    PAGES.bookings,
  ),
  feature(
    "A refusal shown under a relation field",
    'errors[{ index, message, field: "guestId", retryable: false }]',
    PAGES.bookings,
  ),
  feature(
    "An event action run from the keyboard with Shift and a letter",
    'eventActions[{ shortcut: "I", visibleWhen }]',
    PAGES.bookings,
  ),
  feature(
    "The period printed on an A4 landscape sheet",
    "toolbar: { print: true }",
    PAGES.bookings,
  ),
];
