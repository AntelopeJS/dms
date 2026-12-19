import { KeyValueList } from "@antelopejs/interface-dms/base";
import { Calendar } from "@antelopejs/interface-dms/base/calendar";
import { Grid, GridRow } from "@antelopejs/interface-dms/base/grid";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { demoGuide } from "../../table-view/guide";
import { CALENDAR_API, calendarCategory } from "../category";
import { TEAM_CATEGORIES } from "../team/data";
import { DEMO_TIME_ZONE } from "../time";
import { ROOM_OPTIONS, ROOMS } from "./data";

export const CALENDAR_EMBEDDED_SLUG = "calendar-embedded";
export const CALENDAR_EMBEDDED_API = `${CALENDAR_API}/embedded`;

const UPCOMING_DAYS = 14;

const BOOKINGS = {
  categories: TEAM_CATEGORIES,
  time: {
    weekStartsOn: 1 as const,
    zone: DEMO_TIME_ZONE,
    dayStart: "08:00",
    dayEnd: "19:00",
  },
  fields: [
    { id: "title", label: "Title", required: true },
    { id: "categoryId", label: "Team" },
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

export const bookingsCalendar = Calendar({
  categories: BOOKINGS.categories,
  time: BOOKINGS.time,
  source: {
    fetchUrl: `${CALENDAR_EMBEDDED_API}/events`,
    saveUrl: `${CALENDAR_EMBEDDED_API}/save`,
  },
  title: "Bookings",
  views: ["week", "day", "list"],
  sidebar: { sections: ["miniCalendar", "categories"] },
  editing: { fields: BOOKINGS.fields, details: { container: "drawer" } },
  height: "34rem",
});

/**
 * The bookings of the calendars the header opens. A block a header button opens
 * takes the page's position, so they save under the page's `edit` grant.
 */
const HEADER_BOOKINGS = {
  categories: BOOKINGS.categories,
  time: BOOKINGS.time,
  source: {
    fetchUrl: `${CALENDAR_EMBEDDED_API}/events`,
    saveUrl: `${CALENDAR_EMBEDDED_API}/header-save`,
  },
  editing: {
    fields: BOOKINGS.fields,
    details: { container: "popover" as const },
  },
};

export const roomScheduleModal = Calendar({
  ...HEADER_BOOKINGS,
  views: ["week", "day"],
  sidebar: false,
  height: "fill",
});

export const bookingsDrawer = Calendar({
  ...HEADER_BOOKINGS,
  views: [
    { id: "next", type: "list", days: UPCOMING_DAYS, label: "Upcoming" },
    "day",
  ],
  sidebar: false,
  toolbar: { title: false, refresh: true },
  height: "fill",
});

@RegisterPage()
export class PageCalendarEmbedded extends PageController(
  CALENDAR_EMBEDDED_SLUG,
  {
    displayName: "In containers (grid, modal, drawer)",
    icon: "i-ph-squares-four",
    category: calendarCategory,
    order: 30,
    description:
      "The calendar wherever a block goes: in a narrow grid column beside a list, in a modal and in a drawer opened from the header, and read-only from a route without a save route. It adapts to the width it is given, not to the window's.",
  },
  DefaultLayout({
    fullWidth: true,
    headerActions: [
      {
        label: "Room schedule",
        icon: "i-ph-frame-corners",
        target: {
          type: "modal",
          size: "5xl",
          title: "Room schedule",
          description: "The bookings of the week, or of one day",
          component: roomScheduleModal,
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
        permission: "calendar.edit",
        icon: "i-ph-arrow-counter-clockwise",
        target: {
          type: "api",
          url: `${CALENDAR_EMBEDDED_API}/reset`,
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
      text: "A Grid row of three blocks: the rooms, the booking rules, and the calendar in the third column. The calendar adapts to the width of its column, not to the window's.",
    },
    {
      label: "Open the room schedule",
      text: 'A header button whose target is a modal (type: "modal", component) holding a Calendar. height: "fill" takes the height of the modal body.',
    },
    {
      label: "Open my bookings",
      text: 'A drawer target (type: "drawer", direction: "right") holding a Calendar: views lists the next 14 days, or one day. Book a room twice at once from either one: the route refuses it under the location field, in every container alike.',
    },
    {
      label: "Read the on-call turns",
      text: "A source.fetchUrl and no source.saveUrl make a read-only calendar: nothing is dragged and nothing is created. toolbar: false hides the toolbar, and the month view is its only view. It sets no time.zone, so it draws in your own zone, unlike the Brussels calendars above.",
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
            { label: "Hours", value: "The calendar draws 08:00 to 19:00" },
          ],
        }),
      )
      .child("calendar", bookingsCalendar),
  );

  static onCall = Calendar({
    title: "IT on call",
    source: { fetchUrl: `${CALENDAR_EMBEDDED_API}/on-call` },
    views: ["month"],
    time: { weekStartsOn: 1 },
    toolbar: false,
    height: "26rem",
  });
}
