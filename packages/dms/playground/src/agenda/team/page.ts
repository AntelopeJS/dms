import { Banner } from "@antelopejs/interface-dms/base";
import { FullAgenda } from "@antelopejs/interface-dms/base/full-agenda";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { AGENDA_API, agendaCategory } from "../category";
import { DEMO_TIME_ZONE } from "../time";
import { TEAM_CALENDARS } from "./data";

export const AGENDA_TEAM_SLUG = "agenda-team";
export const AGENDA_TEAM_API = `${AGENDA_API}/team`;
/** The topic the save route publishes on, and the agenda reads again on. */
export const AGENDA_TEAM_TOPIC = "playground:agenda-team";

/** The hours a meeting may take, as the route checks them. */
export const TEAM_DAY_START = "07:00";
export const TEAM_DAY_END = "21:00";

const HOUR_HEIGHT = 56;

@RegisterPage()
export class PageAgendaTeam extends PageController(
  AGENDA_TEAM_SLUG,
  {
    displayName: "Team calendar (full page)",
    icon: "i-ph-users-three",
    category: agendaCategory,
    order: 10,
    description:
      "A team's meetings by month, week, day or list, on a page that fills the window: five coloured calendars toggled from the sidebar, dragged and resized, created with a click, opened in a drawer. A weekday standup repeats. The route refuses a meeting outside 07:00 to 21:00, answers a conflict when a meeting changed meanwhile, and tells the other tabs.",
  },
  DefaultLayout({
    fullWidth: true,
    fillHeight: true,
    headerActions: [
      {
        label: "Reset the agenda",
        icon: "i-ph-arrow-counter-clockwise",
        target: {
          type: "api",
          url: `${AGENDA_TEAM_API}/reset`,
          method: "POST",
          successMessage: "The agenda is back as it started",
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
      "Drag a meeting or stretch its end: a drop outside 07:00 to 21:00 goes back with the route's message. Click an empty slot to create a meeting. Move one Design standup and pick this occurrence or the whole series. Open the page in two tabs: a save in one reaches the other.",
    dismissible: true,
  });

  static agenda = FullAgenda({
    title: "Team calendar",
    fetchUrl: `${AGENDA_TEAM_API}/events`,
    saveUrl: `${AGENDA_TEAM_API}/save`,
    realtimeTopic: AGENDA_TEAM_TOPIC,
    conflicts: "detect",
    calendars: TEAM_CALENDARS,
    views: ["month", "week", "day", "list"],
    initialView: "week",
    weekStartsOn: 1,
    /**
     * A Belgian team: its office hours (the route's 07:00 to 21:00) are
     * Brussels hours, whatever the reader's zone.
     */
    timeZone: DEMO_TIME_ZONE,
    dayStart: TEAM_DAY_START,
    dayEnd: TEAM_DAY_END,
    hourHeight: HOUR_HEIGHT,
    scrollTime: "08:00",
    create: { trigger: "click", buttonLabel: "New meeting" },
    details: { container: "drawer", size: "md" },
    fields: [
      { id: "title", label: "Title", required: true },
      { id: "calendarId", label: "Calendar" },
      { id: "allDay", label: "All day" },
      { id: "start", label: "Start" },
      { id: "end", label: "End" },
      { id: "location", label: "Location", placeholder: "Room or video call" },
      { id: "description", label: "Description", kind: "richText" },
    ],
    recurringEdit: "ask",
    sidebar: {
      position: "left",
      sections: ["miniCalendar", "calendars", "upcoming", "tip"],
      tip: "Drag a meeting to move it. Click an empty slot to create one.",
    },
    legend: { title: "Team calendars", toggles: true, counts: true },
    search: true,
    toolbar: { datePicker: true, exportIcs: true, refresh: true },
    eventContent: { avatar: true, location: true },
  });
}
