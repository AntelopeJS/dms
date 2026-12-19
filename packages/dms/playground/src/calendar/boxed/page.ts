import { Calendar } from "@antelopejs/interface-dms/base/calendar";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { demoGuide } from "../../table-view/guide";
import { CALENDAR_API, calendarCategory } from "../category";
import { DEMO_TIME_ZONE } from "../time";
import { BOXED_CATEGORIES, BOXED_LOCATIONS } from "./data";

export const CALENDAR_BOXED_SLUG = "calendar-boxed";
export const CALENDAR_BOXED_API = `${CALENDAR_API}/boxed`;

const THREE_DAYS = 3;

@RegisterPage()
export class PageCalendarBoxed extends PageController(
  CALENDAR_BOXED_SLUG,
  {
    displayName: "Sales calendar (boxed page)",
    icon: "i-ph-briefcase",
    category: calendarCategory,
    order: 20,
    description:
      "The same kind of calendar in a boxed page: the sidebar on the right, the meeting's form in a drawer on the right, filters by place and category, actions on each meeting and in the toolbar.",
  },
  DefaultLayout({
    fullWidth: false,
    headerActions: [
      {
        label: "Reset the calendar",
        permission: "calendar.edit",
        icon: "i-ph-arrow-counter-clockwise",
        target: {
          type: "api",
          url: `${CALENDAR_BOXED_API}/reset`,
          method: "POST",
          successMessage: "The calendar is back as it started",
        },
      },
    ],
  }),
) {
  static guide = demoGuide([
    {
      label: "Click a meeting",
      text: "editing.details.editDirectly opens the form at once, in a drawer. Save writes the meeting through source.saveUrl.",
    },
    {
      label: "Run a meeting's action",
      text: 'eventActions: "Mark as done" is an api target offered while data.done is false (visibleWhen). It dims the meeting and adds a badge. "Duplicate next week" copies the meeting seven days later. Both sit in the details and in the right-click menu, and both need the edit action of the calendar, as the save does.',
    },
    {
      label: "Filter by place or category",
      text: "quickFilters: the toolbar's selects send quickFilter_location=Namur,Liège and quickFilter_categoryId=demo to the route, which filters on the server.",
    },
    {
      label: "Send the week's summary",
      text: "customButtons: an api target that receives the range shown ({{row.from}} and {{row.to}}). The route answers how many meetings it summed up.",
    },
    {
      label: "Read the week numbers",
      text: "time.weekNumbers draws them in the month view, in the week header and in the mini calendar. views offers week, month, 3 days and list.",
    },
  ]);

  static calendar = Calendar({
    title: "Sales calendar",
    description: "Sales team, Liège branch",
    source: {
      fetchUrl: `${CALENDAR_BOXED_API}/events`,
      saveUrl: `${CALENDAR_BOXED_API}/save`,
    },
    categories: BOXED_CATEGORIES,
    views: [
      "week",
      "month",
      { id: "three", type: "days", days: THREE_DAYS, label: "3 days" },
      "list",
    ],
    time: {
      weekStartsOn: 1,
      zone: DEMO_TIME_ZONE,
      hiddenDays: [0],
      dayStart: "08:00",
      dayEnd: "19:00",
      weekNumbers: true,
    },
    height: "40rem",
    editing: {
      details: { editDirectly: true },
      fields: [
        { id: "title", label: "Subject", required: true },
        { id: "client", label: "Client", kind: "text" },
        { id: "categoryId", label: "Type" },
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
    },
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
          url: `${CALENDAR_BOXED_API}/done?id={{row.id}}`,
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
          url: `${CALENDAR_BOXED_API}/duplicate?id={{row.id}}`,
          method: "POST",
          successMessage: "{title} is copied seven days later",
        },
      },
    ],
    customButtons: [
      {
        id: "recap",
        label: "Send the summary",
        icon: "i-ph-paper-plane-tilt",
        target: {
          type: "api",
          url: `${CALENDAR_BOXED_API}/recap?from={{row.from}}&to={{row.to}}`,
          method: "POST",
          successMessage: "The summary is sent to the team",
        },
      },
    ],
    quickFilters: [
      {
        label: "Location",
        field: "location",
        options: BOXED_LOCATIONS,
        multiple: true,
      },
      {
        label: "Type",
        field: "categoryId",
        options: BOXED_CATEGORIES.map(({ id, label }) => ({
          value: id,
          label,
        })),
        multiple: true,
      },
    ],
    sidebar: {
      position: "right",
      sections: ["miniCalendar", "categories", "upcoming"],
    },
  });
}
