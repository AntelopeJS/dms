import { FullAgenda } from "@antelopejs/interface-dms/base/full-agenda";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { demoGuide } from "../../table-view/guide";
import { AGENDA_API, agendaCategory } from "../category";
import type { FacetFields } from "../query";
import { DEMO_TIME_ZONE } from "../time";
import { BOXED_CALENDARS, BOXED_LOCATIONS } from "./data";

export const AGENDA_BOXED_SLUG = "agenda-boxed";
export const AGENDA_BOXED_API = `${AGENDA_API}/boxed`;

/** The facet ids of the page, mapped by the route to the event fields they filter. */
export const BOXED_FACET_FIELDS: FacetFields = {
  location: "location",
  calendar: "calendarId",
};

const THREE_DAYS = 3;
const SIDEBAR_WIDTH = 240;

@RegisterPage()
export class PageAgendaBoxed extends PageController(
  AGENDA_BOXED_SLUG,
  {
    displayName: "Sales agenda (boxed page)",
    icon: "i-ph-briefcase",
    category: agendaCategory,
    order: 20,
    description:
      "The same kind of agenda in a boxed page: the sidebar on the right, the meeting's form in a drawer on the right, filters by place and calendar, tooltips, actions on each meeting and in the toolbar, overlapping meetings stacked.",
  },
  DefaultLayout({
    fullWidth: false,
    headerActions: [
      {
        label: "Reset the agenda",
        permission: "agenda.edit",
        icon: "i-ph-arrow-counter-clockwise",
        target: {
          type: "api",
          url: `${AGENDA_BOXED_API}/reset`,
          method: "POST",
          successMessage: "The agenda is back as it started",
        },
      },
    ],
  }),
) {
  static guide = demoGuide([
    {
      label: "Click a meeting",
      text: "details: { editDirectly: true } opens the form at once, in a drawer. Save writes the meeting through saveUrl.",
    },
    {
      label: "Run a meeting's action",
      text: 'eventActions: "Mark as done" is an api target offered while data.done is false (visibleWhen). It dims the meeting and adds a badge. "Duplicate next week" copies the meeting seven days later. Both sit in the details and in the right-click menu, and both need the edit action of the agenda, as the save does.',
    },
    {
      label: "Filter by place or calendar",
      text: "facets: the toolbar's selects send facet_location=Namur,Liège and facet_calendar=demo to the route, which filters on the server.",
    },
    {
      label: "Look at Tuesday and Thursday",
      text: 'overlap: "stack" stacks overlapping meetings with an offset. Hover one: tooltips shows its time, place and client.',
    },
    {
      label: "Send the week's summary",
      text: "toolbarActions: an api target that receives the range shown ({{row.from}} and {{row.to}}). The route answers how many meetings it summed up.",
    },
    {
      label: "Read the week numbers",
      text: "weekNumbers draws them in the month view, in the week header and in the mini calendar. views offers week, month, 3 days and list.",
    },
  ]);

  static agenda = FullAgenda({
    title: "Sales agenda",
    description: "Sales team, Liège branch",
    fetchUrl: `${AGENDA_BOXED_API}/events`,
    saveUrl: `${AGENDA_BOXED_API}/save`,
    calendars: BOXED_CALENDARS,
    views: [
      "week",
      "month",
      { id: "three", type: "days", duration: THREE_DAYS, label: "3 days" },
      "list",
    ],
    weekStartsOn: 1,
    timeZone: DEMO_TIME_ZONE,
    hiddenDays: [0],
    dayStart: "08:00",
    dayEnd: "19:00",
    weekNumbers: true,
    overlap: "stack",
    tooltips: true,
    height: "40rem",
    details: { editDirectly: true },
    fields: [
      { id: "title", label: "Subject", required: true },
      { id: "client", label: "Client", kind: "text" },
      { id: "calendarId", label: "Type" },
      { id: "start", label: "Start" },
      { id: "end", label: "End" },
      {
        id: "location",
        label: "Location",
        kind: "select",
        options: BOXED_LOCATIONS,
      },
      { id: "description", label: "Notes", kind: "longText" },
    ],
    eventActions: [
      {
        id: "done",
        label: "Mark as done",
        icon: "i-ph-check-circle",
        tone: "success",
        permission: "edit",
        visibleWhen: { field: "done", in: [false] },
        target: {
          type: "api",
          url: `${AGENDA_BOXED_API}/done?id={{row.id}}`,
          method: "POST",
          successMessage: "{title} is marked as done",
        },
      },
      {
        id: "duplicate",
        label: "Duplicate next week",
        icon: "i-ph-copy",
        permission: "edit",
        target: {
          type: "api",
          url: `${AGENDA_BOXED_API}/duplicate?id={{row.id}}`,
          method: "POST",
          successMessage: "{title} is copied seven days later",
        },
      },
    ],
    toolbarActions: [
      {
        id: "recap",
        label: "Send the summary",
        icon: "i-ph-paper-plane-tilt",
        target: {
          type: "api",
          url: `${AGENDA_BOXED_API}/recap?from={{row.from}}&to={{row.to}}`,
          method: "POST",
          successMessage: "The summary is sent to the team",
        },
      },
    ],
    facets: [
      {
        id: "location",
        label: "Location",
        field: "location",
        options: BOXED_LOCATIONS,
        multiple: true,
      },
      {
        id: "calendar",
        label: "Type",
        field: "calendarId",
        options: BOXED_CALENDARS.map(({ id, label }) => ({
          value: id,
          label,
        })),
        multiple: true,
      },
    ],
    sidebar: {
      position: "right",
      width: SIDEBAR_WIDTH,
      sections: ["miniCalendar", "calendars", "upcoming"],
    },
    legend: { title: "Meeting types" },
  });
}
