import { Banner } from "@antelopejs/interface-dms/base";
import { FullAgenda } from "@antelopejs/interface-dms/base/full-agenda";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { AGENDA_API, agendaCategory } from "../category";
import { DEMO_TIME_ZONE } from "../time";
import { ENTRY_CALENDARS } from "./data";

export const AGENDA_ROSTER_SLUG = "agenda-roster";
export const AGENDA_ROSTER_API = `${AGENDA_API}/roster`;

const ONE_WEEK = 7;
const THREE_WEEKS = 21;
const MONDAY = 1;

@RegisterPage()
export class PageAgendaRoster extends PageController(
  AGENDA_ROSTER_SLUG,
  {
    displayName: "Staff roster (timeline by day)",
    icon: "i-ph-calendar-check",
    category: agendaCategory,
    order: 50,
    description:
      "A store chain's roster for this week and the two after it: a row per person grouped by store, a column per day. Shifts, leave, sickness, training and recovery are coloured entries, and the people and stores come from the events route.",
  },
  DefaultLayout({
    fullWidth: true,
    headerActions: [
      {
        label: "Reset the roster",
        permission: "agenda.edit",
        icon: "i-ph-arrow-counter-clockwise",
        target: {
          type: "api",
          url: `${AGENDA_ROSTER_API}/reset`,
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

  static agenda = FullAgenda({
    title: "Staff roster",
    description: "A row per person, a column per day",
    fetchUrl: `${AGENDA_ROSTER_API}/events`,
    saveUrl: `${AGENDA_ROSTER_API}/save`,
    calendars: ENTRY_CALENDARS,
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
