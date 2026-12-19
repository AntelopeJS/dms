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

function feature(
  name: string,
  api: string,
  demo: string,
  options: string[] = [],
): PlaygroundFeature {
  return { area: AREA, feature: name, api, demo, options };
}

/** The Calendar block's features, page by page. */
export const CALENDAR_FEATURES: PlaygroundFeature[] = [
  feature(
    "A calendar filling a full page",
    "DefaultLayout({ fullWidth: true, fillHeight: true }), height defaults to fill",
    PAGES.team,
  ),
  feature(
    "Month, week, day and list views",
    'views: ["month", "week", "day", "list"]',
    PAGES.team,
    ['views=["month","week","day","list"]'],
  ),
  feature(
    "Events dragged and resized, saved at once, with an undo",
    "source.saveUrl, the undo of saving.undoSeconds (6 seconds by default)",
    PAGES.team,
    ["source.saveUrl", "!saving.undoSeconds"],
  ),
  feature(
    "A click on an empty slot creates an event",
    'editing.create: { trigger: "click" }',
    PAGES.team,
    ['editing.create.trigger="click"'],
  ),
  feature(
    "Event details in a drawer",
    'editing.details: { container: "drawer" }',
    PAGES.team,
    ['editing.details.container="drawer"'],
  ),
  feature(
    "A recurring event, an occurrence or the series edited",
    'events[].recurrence, recurrence: { edit: "ask" }',
    PAGES.team,
    ['recurrence.edit="ask"'],
  ),
  feature(
    "A series kept at its wall clock in its own zone",
    'events[].recurrence.timeZone: "Europe/Brussels"',
    PAGES.team,
  ),
  feature(
    "Sidebar: mini calendar, legend with toggles and counts, upcoming events",
    'sidebar: { sections: ["miniCalendar", "categories", "upcoming"] }, categories',
    PAGES.team,
    ['sidebar.sections=["miniCalendar","categories","upcoming"]', "categories"],
  ),
  feature(
    "Search on the server, ICS export",
    "search: true (sent as q), toolbar: { exportIcs: true }",
    PAGES.team,
    ["search=true", "toolbar.exportIcs=true"],
  ),
  feature(
    "Conflicts detected on events changed meanwhile",
    'saving: { conflicts: "detect" }, CalendarChange.revision, conflicts[{ current }], overwrite',
    PAGES.team,
    ['saving.conflicts="detect"'],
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
    ["source.realtimeTopic"],
  ),
  feature(
    "A calendar in a fixed time zone",
    'time: { zone: "Europe/Brussels" }',
    PAGES.team,
    ['time.zone="Europe/Brussels"'],
  ),
  feature(
    "A calendar in a boxed page, the sidebar on the right",
    'DefaultLayout({ fullWidth: false }), sidebar: { position: "right" }',
    PAGES.boxed,
    ['sidebar.position="right"'],
  ),
  feature(
    "Details in a drawer, the form at once",
    "editing.details: { editDirectly: true }, container defaulting to drawer",
    PAGES.boxed,
    ["editing.details.editDirectly=true", "!editing.details.container"],
  ),
  feature(
    "Toolbar quick filters filtered on the server",
    "quickFilters [{ field, label, options }] (quickFilter_<field>=a,b)",
    PAGES.boxed,
    ["quickFilters"],
  ),
  feature(
    "Actions on an event and in the toolbar",
    "eventActions [{ target, visibleWhen, permission }], customButtons",
    PAGES.boxed,
    ["eventActions", "customButtons"],
  ),
  feature("Week numbers", "time: { weekNumbers: true }", PAGES.boxed, [
    "time.weekNumbers=true",
  ]),
  feature(
    "A view of three days, a week without Sunday",
    'views: [{ type: "days", days: 3 }], time: { hiddenDays: [0] }',
    PAGES.boxed,
    ["views", "time.hiddenDays=[0]"],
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
  feature("A calendar without a toolbar", "toolbar: false", PAGES.embedded, [
    "toolbar=false",
  ]),
  feature(
    "A read-only calendar from a route",
    "Calendar({ source: { fetchUrl } }) without source.saveUrl",
    PAGES.embedded,
    ["source.fetchUrl", "!source.saveUrl"],
  ),
  feature(
    "A timeline by slot: a row per person, a column per slot of the day",
    'views: [{ type: "timeline", scale: "slot", days: 7 }], resources: { slots }',
    PAGES.planning,
    ["views", "resources.slots"],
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
    ["resources.items", "resources.groups"],
  ),
  feature(
    "A one-day view with a column per person, three at once",
    'views: [{ type: "resources", resourcesAtOnce: 3 }]',
    PAGES.planning,
    ["views"],
  ),
  feature(
    "The sidebar lists the people and picks the ones shown",
    'sidebar: { sections: ["miniCalendar", "resources", "categories"] }',
    PAGES.planning,
    ['sidebar.sections=["miniCalendar","resources","categories"]'],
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
    'views: [{ type: "timeline", scale: "day", days: 21 }], defaultView: "weeks"',
    PAGES.roster,
    ["views", 'defaultView="weeks"'],
  ),
  feature(
    "People and stores served by the events route, a store folded",
    "CalendarData.resources, resourceGroups[{ collapsed }]",
    PAGES.roster,
  ),
  feature(
    "A store whose rows are read-only",
    "CalendarData.resources[{ editable: false }]",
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
    ["sidebar=false", "categories"],
  ),
  feature(
    "A calendar that creates no event, its details in a popover",
    'editing: { create: false, details: { container: "popover" } }',
    PAGES.roster,
    ["editing.create=false", 'editing.details.container="popover"'],
  ),
  feature(
    "A year planner: a row per month, a cell per day",
    'views: ["year", "month", "list"]',
    PAGES.leave,
    ['views=["year","month","list"]'],
  ),
  feature(
    "Changes kept until the user saves, with a save bar and Ctrl+S",
    'saving: { mode: "staged" }',
    PAGES.leave,
    ['saving.mode="staged"'],
  ),
  feature(
    "A review of each change, before and after, before it is saved",
    "saving: { review: true }",
    PAGES.leave,
    ["saving.review=true"],
  ),
  feature(
    "A leave drafted by dragging across empty days",
    'editing.create: { trigger: "drag" }',
    PAGES.leave,
    ['editing.create.trigger="drag"'],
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
    ["propose.param", "propose.url", "customButtons"],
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
    "relation.searchUrl read with ?ids=, relation.keyMapping.value",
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
    ["eventActions"],
  ),
  feature(
    "The period printed on an A4 landscape sheet",
    "toolbar: { print: true }",
    PAGES.bookings,
    ["toolbar.print=true"],
  ),
];
