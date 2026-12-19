import { Banner } from "@antelopejs/interface-dms/base";
import { Calendar } from "@antelopejs/interface-dms/base/calendar";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { CALENDAR_API, calendarCategory } from "../category";
import { DEMO_TIME_ZONE } from "../time";
import {
  PLANNING_CATEGORIES,
  PLANNING_GROUPS,
  PLANNING_RESOURCES,
  PLANNING_SLOTS,
} from "./data";

export const CALENDAR_PLANNING_SLUG = "calendar-planning";
export const CALENDAR_PLANNING_API = `${CALENDAR_API}/planning`;

const ONE_WEEK = 7;
const TWO_WEEKS = 14;
const SATURDAY = 6;
const SUNDAY = 0;
const PEOPLE_AT_ONCE = 3;

@RegisterPage()
export class PageCalendarPlanning extends PageController(
  CALENDAR_PLANNING_SLUG,
  {
    displayName: "Resource schedule (slots)",
    icon: "i-ph-users-four",
    category: calendarCategory,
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
        permission: "calendar.edit",
        icon: "i-ph-arrow-counter-clockwise",
        target: {
          type: "api",
          url: `${CALENDAR_PLANNING_API}/reset`,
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

  static calendar = Calendar({
    title: "Resource schedule",
    description: "Design office: drawings, estimates, reviews and permit files",
    source: {
      fetchUrl: `${CALENDAR_PLANNING_API}/events`,
      saveUrl: `${CALENDAR_PLANNING_API}/save`,
    },
    categories: PLANNING_CATEGORIES,
    resources: {
      items: PLANNING_RESOURCES,
      groups: PLANNING_GROUPS,
      slots: PLANNING_SLOTS,
    },
    views: [
      {
        id: "week",
        type: "timeline",
        scale: "slot",
        days: ONE_WEEK,
        label: "Week",
      },
      {
        id: "two-weeks",
        type: "timeline",
        scale: "slot",
        days: TWO_WEEKS,
        label: "2 weeks",
      },
      {
        id: "day",
        type: "resources",
        days: 1,
        resourcesAtOnce: PEOPLE_AT_ONCE,
        label: "Day",
      },
    ],
    defaultView: "week",
    time: {
      weekStartsOn: 1,
      hiddenDays: [SUNDAY, SATURDAY],
      zone: DEMO_TIME_ZONE,
      dayStart: "08:00",
      dayEnd: "17:00",
    },
    editing: {
      create: { trigger: "doubleClick", buttonLabel: "New task" },
      details: { container: "drawer" },
      fields: [
        { id: "title", label: "Client", required: true },
        { id: "resourceIds", label: "Assigned to" },
        { id: "categoryId", label: "Type of task" },
        { id: "start", label: "Start" },
        { id: "end", label: "End" },
        { id: "dossier", label: "Dossier" },
        { id: "remark", label: "Remark", kind: "longText" },
      ],
    },
    sidebar: {
      position: "right",
      sections: ["miniCalendar", "resources", "categories"],
    },
  });
}
