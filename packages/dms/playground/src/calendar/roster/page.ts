import { Banner } from "@antelopejs/interface-dms/base";
import { Calendar } from "@antelopejs/interface-dms/base/calendar";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { CALENDAR_API, calendarCategory } from "../category";
import { DEMO_TIME_ZONE } from "../time";
import { ENTRY_CATEGORIES } from "./data";

export const CALENDAR_ROSTER_SLUG = "calendar-roster";
export const CALENDAR_ROSTER_API = `${CALENDAR_API}/roster`;

const ONE_WEEK = 7;
const THREE_WEEKS = 21;
const MONDAY = 1;

@RegisterPage()
export class PageCalendarRoster extends PageController(
  CALENDAR_ROSTER_SLUG,
  {
    displayName: "Staff roster (timeline by day)",
    icon: "i-ph-calendar-check",
    category: calendarCategory,
    order: 50,
    description:
      "A store chain's roster for this week and the two after it: a row per person grouped by store, a column per day. Shifts, leave, sickness, training and recovery are coloured entries, and the people and stores come from the events route.",
  },
  DefaultLayout({
    fullWidth: true,
    headerActions: [
      {
        label: "Reset the roster",
        permission: "calendar.edit",
        icon: "i-ph-arrow-counter-clockwise",
        target: {
          type: "api",
          url: `${CALENDAR_ROSTER_API}/reset`,
          method: "POST",
          successMessage: "The roster is back as it was published",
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
      "The three-week view opens on this week and the two after it. Each store folds with its count, and Spa starts folded. Drag a shift to another day or another person: the route refuses a second entry the same day. The Luxembourg rows are read-only, nothing is dragged there and nothing is dropped on them. Switch to Week for one week.",
    dismissible: true,
  });

  static calendar = Calendar({
    title: "Staff roster",
    description: "A row per person, a column per day",
    fetchUrl: `${CALENDAR_ROSTER_API}/events`,
    saveUrl: `${CALENDAR_ROSTER_API}/save`,
    categories: ENTRY_CATEGORIES,
    views: [
      {
        id: "weeks",
        type: "timeline",
        scale: "day",
        duration: THREE_WEEKS,
        label: "3 weeks",
      },
      {
        id: "week",
        type: "timeline",
        scale: "day",
        duration: ONE_WEEK,
        label: "Week",
      },
    ],
    initialView: "weeks",
    weekStartsOn: MONDAY,
    timeZone: DEMO_TIME_ZONE,
    sidebar: false,
    legend: { toggles: true, counts: false, title: "Entry types" },
    details: { container: "popover" },
    create: false,
    eventContent: { time: false, subtitle: true },
    height: "40rem",
  });
}
