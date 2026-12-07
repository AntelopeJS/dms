import { KeyValueList } from "@antelopejs/interface-dms/base";
import { FullAgenda } from "@antelopejs/interface-dms/base/full-agenda";
import { Grid, GridRow } from "@antelopejs/interface-dms/base/grid";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { demoGuide } from "../../table-view/guide";
import { AGENDA_API, agendaCategory } from "../category";
import { TEAM_CALENDARS } from "../team/data";
import { DEMO_TIME_ZONE } from "../time";
import { ROOM_OPTIONS, ROOMS } from "./data";

export const AGENDA_EMBEDDED_SLUG = "agenda-embedded";
export const AGENDA_EMBEDDED_API = `${AGENDA_API}/embedded`;

const UPCOMING_DAYS = 14;

/** The routes and the hours every agenda of the page shares. */
const BOOKINGS = {
  fetchUrl: `${AGENDA_EMBEDDED_API}/events`,
  saveUrl: `${AGENDA_EMBEDDED_API}/save`,
  calendars: TEAM_CALENDARS,
  weekStartsOn: 1 as const,
  /** The office's rooms are booked in Brussels time. */
  timeZone: DEMO_TIME_ZONE,
  dayStart: "08:00",
  dayEnd: "19:00",
  fields: [
    { id: "title", label: "Title", required: true },
    { id: "calendarId", label: "Team" },
    { id: "start", label: "Start" },
    { id: "end", label: "End" },
    {
      id: "location",
      label: "Room",
      kind: "select" as const,
      options: ROOM_OPTIONS,
      required: true,
    },
  ],
};

/** The room planning opened in a modal: a week or a day. */
const planningModal = FullAgenda({
  ...BOOKINGS,
  views: ["week", "day"],
  sidebar: false,
  details: { container: "popover" },
  height: "fill",
});

/** The bookings opened in a drawer: the list of the next days, or one day. */
const bookingsDrawer = FullAgenda({
  ...BOOKINGS,
  views: [
    { id: "next", type: "list", duration: UPCOMING_DAYS, label: "Upcoming" },
    "day",
  ],
  sidebar: false,
  toolbar: { title: false, refresh: true },
  details: { container: "popover" },
  height: "fill",
});

@RegisterPage()
export class PageAgendaEmbedded extends PageController(
  AGENDA_EMBEDDED_SLUG,
  {
    displayName: "In containers (grid, modal, drawer)",
    icon: "i-ph-squares-four",
    category: agendaCategory,
    order: 30,
    description:
      "The agenda wherever a block goes: in a narrow grid column beside a list, in a modal and in a drawer opened from the header, and read-only from a route without a save route. It adapts to the width it is given, not to the window's.",
  },
  DefaultLayout({
    fullWidth: true,
    headerActions: [
      {
        label: "Room planning",
        icon: "i-ph-frame-corners",
        target: {
          type: "modal",
          size: "5xl",
          title: "Room planning",
          description: "The bookings of the week, or of one day",
          component: planningModal,
        },
      },
      {
        label: "My bookings",
        icon: "i-ph-sidebar-simple",
        target: {
          type: "drawer",
          direction: "right",
          size: "lg",
          title: "Upcoming bookings",
          component: bookingsDrawer,
        },
      },
      {
        label: "Reset the bookings",
        icon: "i-ph-arrow-counter-clockwise",
        target: {
          type: "api",
          url: `${AGENDA_EMBEDDED_API}/reset`,
          method: "POST",
          successMessage: "The bookings are back as they started",
        },
      },
    ],
  }),
) {
  static guide = demoGuide([
    {
      label: "Look at the narrow column",
      text: "A Grid row of three blocks: the rooms, the booking rules, and the agenda in the third column. The agenda adapts to the width of its column, not to the window's.",
    },
    {
      label: "Open the room planning",
      text: 'A header button whose target is a modal (type: "modal", component) holding a FullAgenda. height: "fill" takes the height of the modal body.',
    },
    {
      label: "Open my bookings",
      text: 'A drawer target (type: "drawer", direction: "right") holding a FullAgenda: views lists the next 14 days, or one day. Book a room twice at once from either one: the route refuses it under the location field, in every container alike.',
    },
    {
      label: "Read the on-call turns",
      text: "A fetchUrl and no saveUrl make a read-only agenda: nothing is dragged and nothing is created. toolbar: false hides the toolbar, and the month view is its only view. It sets no timeZone, so it draws in your own zone, unlike the Brussels agendas above.",
    },
  ]);

  static layout = Grid({ gap: "1rem" }).child(
    "row",
    GridRow()
      .child(
        "rooms",
        KeyValueList({
          title: "Meeting rooms",
          items: ROOMS.map(({ name, description }) => ({
            id: name,
            label: name,
            value: description,
          })),
        }),
      )
      .child(
        "rules",
        KeyValueList({
          title: "Booking rules",
          items: [
            { label: "Title", value: "Every booking needs one" },
            { label: "Room", value: "One booking at a time" },
            { label: "Hours", value: "The agenda draws 08:00 to 19:00" },
          ],
        }),
      )
      .child(
        "agenda",
        FullAgenda({
          ...BOOKINGS,
          title: "Bookings",
          views: ["week", "day", "list"],
          sidebar: { sections: ["miniCalendar", "calendars"] },
          details: { container: "drawer" },
          height: "34rem",
        }),
      ),
  );

  static onCall = FullAgenda({
    title: "IT on call",
    /**
     * Read-only: a route and no saveUrl. The turns are computed on each
     * read, so they follow the current week.
     */
    fetchUrl: `${AGENDA_EMBEDDED_API}/on-call`,
    views: ["month"],
    weekStartsOn: 1,
    toolbar: false,
    height: "26rem",
  });
}
