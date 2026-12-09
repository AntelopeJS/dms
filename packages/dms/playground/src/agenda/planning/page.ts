import { Banner } from "@antelopejs/interface-dms/base";
import { FullAgenda } from "@antelopejs/interface-dms/base/full-agenda";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { AGENDA_API, agendaCategory } from "../category";
import { DEMO_TIME_ZONE } from "../time";
import {
  PLANNING_CALENDARS,
  PLANNING_GROUPS,
  PLANNING_RESOURCES,
  PLANNING_SLOTS,
} from "./data";

export const AGENDA_PLANNING_SLUG = "agenda-planning";
export const AGENDA_PLANNING_API = `${AGENDA_API}/planning`;

const ONE_WEEK = 7;
const TWO_WEEKS = 14;
const SATURDAY = 6;
const SUNDAY = 0;
const PEOPLE_AT_ONCE = 3;

@RegisterPage()
export class PageAgendaPlanning extends PageController(
  AGENDA_PLANNING_SLUG,
  {
    displayName: "Resource schedule (slots)",
    icon: "i-ph-users-four",
    category: agendaCategory,
    order: 30,
    description:
      "A design office's schedule: a row per architect, draughtsman, estimator and coordinator, four slots a day, weekends hidden. A task is dragged onto another person or slot, and the route refuses a slot the person already holds. A one-day view puts three people side by side.",
  },
  DefaultLayout({
    fullWidth: true,
    fillHeight: true,
    headerActions: [
      {
        label: "Reset the schedule",
        permission: "agenda.edit",
        icon: "i-ph-arrow-counter-clockwise",
        target: {
          type: "api",
          url: `${AGENDA_PLANNING_API}/reset`,
          method: "POST",
          successMessage: "The schedule is back as it started",
        },
      },
    ],
  }),
) {
  static guide = Banner({
    tone: "info",
    size: "sm",
    title: "What to try",
    description:
      "Drag a task onto another person's row: it moves and keeps its slots. Drop it on a slot the person already holds and the route sends it back with its message. Lemaire starts on Monday S3 and runs on into Tuesday's first slots. Switch to Day to see three people side by side, and pick which ones in the sidebar's resources list.",
    dismissible: true,
  });

  static agenda = FullAgenda({
    title: "Resource schedule",
    description: "Design office: drawings, estimates, reviews and permit files",
    fetchUrl: `${AGENDA_PLANNING_API}/events`,
    saveUrl: `${AGENDA_PLANNING_API}/save`,
    calendars: PLANNING_CALENDARS,
    resources: PLANNING_RESOURCES,
    resourceGroups: PLANNING_GROUPS,
    slots: PLANNING_SLOTS,
    views: [
      {
        id: "week",
        type: "timeline",
        scale: "slot",
        duration: ONE_WEEK,
        label: "Week",
      },
      {
        id: "two-weeks",
        type: "timeline",
        scale: "slot",
        duration: TWO_WEEKS,
        label: "2 weeks",
      },
      {
        id: "day",
        type: "resources",
        duration: 1,
        resourcesAtOnce: PEOPLE_AT_ONCE,
        label: "Day",
      },
    ],
    initialView: "week",
    weekStartsOn: 1,
    hiddenDays: [SUNDAY, SATURDAY],
    timeZone: DEMO_TIME_ZONE,
    dayStart: "08:00",
    dayEnd: "17:00",
    create: { trigger: "doubleClick", buttonLabel: "New task" },
    details: { container: "drawer", size: "md" },
    fields: [
      { id: "title", label: "Client", required: true },
      { id: "resourceIds", label: "Assigned to" },
      { id: "calendarId", label: "Type of task" },
      { id: "start", label: "Start" },
      { id: "end", label: "End" },
      { id: "dossier", label: "Dossier" },
      { id: "remark", label: "Remark", kind: "longText" },
    ],
    sidebar: {
      position: "right",
      sections: ["miniCalendar", "resources", "calendars"],
    },
    legend: { title: "Types of task" },
    eventContent: { subtitle: true },
  });
}
