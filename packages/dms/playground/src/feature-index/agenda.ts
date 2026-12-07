import { FEATURE_AREAS, type PlaygroundFeature } from "./types";

const AREA = FEATURE_AREAS.agenda;
const ROOT = "/agenda";

const PAGES = {
  team: `${ROOT}/agenda-team`,
  boxed: `${ROOT}/agenda-boxed`,
  embedded: `${ROOT}/agenda-embedded`,
};

function feature(name: string, api: string, demo: string): PlaygroundFeature {
  return { area: AREA, feature: name, api, demo };
}

/** The FullAgenda block's features, page by page. */
export const AGENDA_FEATURES: PlaygroundFeature[] = [
  feature(
    "An agenda filling a full page",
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
    "saveUrl, undoSeconds",
    PAGES.team,
  ),
  feature(
    "A click on an empty slot creates an event",
    'create: { trigger: "click" }',
    PAGES.team,
  ),
  feature(
    "Event details in a drawer",
    'details: { container: "drawer" }',
    PAGES.team,
  ),
  feature(
    "A recurring event, an occurrence or the series edited",
    'events[].recurrence, recurringEdit: "ask"',
    PAGES.team,
  ),
  feature(
    "A series kept at its wall clock in its own zone",
    'events[].recurrence.timeZone: "Europe/Brussels"',
    PAGES.team,
  ),
  feature(
    "Sidebar: mini calendar, legend with toggles and counts, tip",
    "sidebar: { sections, tip }, legend: { toggles, counts }",
    PAGES.team,
  ),
  feature(
    "Search on the server, ICS export",
    "search (q), toolbar.exportIcs",
    PAGES.team,
  ),
  feature(
    "Conflicts detected on events changed meanwhile",
    'conflicts: "detect", AgendaChange.revision, conflicts[{ current }], overwrite',
    PAGES.team,
  ),
  feature(
    "A refusal shown under the field it is about",
    "errors[{ index, message, field, retryable }]",
    PAGES.team,
  ),
  feature(
    "Other tabs read the events again after a save",
    "realtimeTopic + PublishMessage in the save route",
    PAGES.team,
  ),
  feature(
    "An agenda in a fixed time zone",
    'timeZone: "Europe/Brussels"',
    PAGES.team,
  ),
  feature(
    "An agenda in a boxed page, the sidebar on the right",
    'DefaultLayout({ fullWidth: false }), sidebar: { position: "right" }',
    PAGES.boxed,
  ),
  feature(
    "Details in a drawer, the form at once",
    "details: { editDirectly: true }",
    PAGES.boxed,
  ),
  feature(
    "Toolbar facets filtered on the server",
    "facets [{ id, field, options }] (facet_<id>=a,b)",
    PAGES.boxed,
  ),
  feature(
    "Actions on an event and in the toolbar",
    "eventActions [{ target, visibleWhen }], toolbarActions",
    PAGES.boxed,
  ),
  feature(
    "Stacked overlaps, week numbers, tooltips",
    'overlap: "stack", weekNumbers, tooltips',
    PAGES.boxed,
  ),
  feature(
    "A view of three days, a week without Sunday",
    'views: [{ type: "days", duration: 3 }], hiddenDays: [0]',
    PAGES.boxed,
  ),
  feature(
    "An agenda in a narrow grid column",
    "Grid › GridRow, FullAgenda in a column",
    PAGES.embedded,
  ),
  feature(
    "An agenda in a modal and in a drawer",
    'target: { type: "modal" | "drawer", component: FullAgenda(…) }',
    PAGES.embedded,
  ),
  feature("An agenda without a toolbar", "toolbar: false", PAGES.embedded),
  feature(
    "A read-only agenda from a route",
    "FullAgenda({ fetchUrl }) without saveUrl",
    PAGES.embedded,
  ),
];
