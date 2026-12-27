import { demoGuide } from "../../table-view/guide";
import { Calendar } from "@antelopejs/interface-dms/base/calendar";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { CALENDAR_API, calendarCategory } from "../category";
import { DEMO_TIME_ZONE } from "../time";
import {
  BOOKED,
  BOOKING_HOSTS,
  BOOKING_ROOMS,
  BOOKINGS_DAY_END,
  BOOKINGS_DAY_START,
} from "./data";

export const CALENDAR_BOOKINGS_SLUG = "calendar-bookings";
export const CALENDAR_BOOKINGS_API = `${CALENDAR_API}/bookings`;
/** The topic the routes publish on, and the calendar reads again on. */
export const CALENDAR_BOOKINGS_TOPIC = "playground:calendar-bookings";

/** The query key of the "First free hour" link, which asks the proposal route for a slot. */
export const BOOKINGS_PLAN_PARAM = "plan";

const SATURDAY = 6;
const SUNDAY = 0;

@RegisterPage()
export class PageCalendarBookings extends PageController(
  CALENDAR_BOOKINGS_SLUG,
  {
    displayName: "Room bookings (booking mode)",
    icon: "i-ph-door-open",
    category: calendarCategory,
    order: 70,
    description:
      "Four rooms and three hosts. A link proposes the first free hour of a room, which opens the booking form filled in. A booking is made for a guest picked from a list the route searches. The route refuses a booking without a room and one for a guest on hold. A guest is checked in from the keyboard, and the day prints on an A4 landscape sheet.",
  },
  DefaultLayout({
    fullWidth: true,
    fillHeight: true,
    headerActions: [
      {
        label: "Reset the bookings",
        permission: "calendar.edit",
        icon: "i-ph-arrow-counter-clockwise",
        target: {
          type: "api",
          url: `${CALENDAR_BOOKINGS_API}/reset`,
          method: "POST",
          successMessage: "The bookings are back as they started",
        },
      },
    ],
  }),
) {
  static guide = demoGuide([
    {
      label: "Press First free hour",
      text: "customButtons links to this page with ?plan=next, and propose reads the proposal route with it. The form opens on the first free hour of an open room, the room and the host filled in. When no room is free the route answers a 404 and its message shows.",
    },
    {
      label: "Pick a guest",
      text: 'editing.fields: a relation field searches the guests route as you type. Grace Hopper is on hold: the route refuses her under the field. Leaving the room empty, or picking Dune, which is closed, is refused under "Room".',
    },
    {
      label: "Check a guest in",
      text: "Focus a booking and press Shift+I: the event action's shortcut runs the check-in, offered on booked events only. toolbar.print draws a Print button for the day, on an A4 landscape sheet.",
    },
  ]);

  static calendar = Calendar({
    title: "Room bookings",
    source: {
      fetchUrl: `${CALENDAR_BOOKINGS_API}/events`,
      saveUrl: `${CALENDAR_BOOKINGS_API}/save`,
      realtimeTopic: CALENDAR_BOOKINGS_TOPIC,
    },
    categories: BOOKING_HOSTS,
    resources: { items: BOOKING_ROOMS },
    views: [
      { id: "rooms", type: "resources", label: "Rooms" },
      "week",
      "day",
      "list",
    ],
    defaultView: "rooms",
    time: {
      weekStartsOn: 1,
      hiddenDays: [SUNDAY, SATURDAY],
      zone: DEMO_TIME_ZONE,
      dayStart: BOOKINGS_DAY_START,
      dayEnd: BOOKINGS_DAY_END,
    },
    editing: {
      create: { trigger: "click", buttonLabel: "New booking" },
      details: { container: "drawer" },
      fields: [
        { id: "title", label: "Title", required: true },
        {
          id: "guestId",
          label: "Guest",
          kind: "relation",
          placeholder: "Find a guest",
          relation: {
            searchUrl: `${CALENDAR_BOOKINGS_API}/guests`,
            keyMapping: { label: "name", value: "id" },
          },
        },
        { id: "categoryId", label: "Host" },
        { id: "resourceIds", label: "Room" },
        { id: "start", label: "Start" },
        { id: "end", label: "End" },
        { id: "notes", label: "Notes", kind: "longText" },
      ],
    },
    eventActions: [
      {
        id: "check-in",
        label: "Check in",
        icon: "i-ph-sign-in",
        tone: "success",
        shortcut: "I",
        permission: "edit",
        visibleWhen: { field: "status", in: [BOOKED] },
        target: {
          type: "api",
          url: `${CALENDAR_BOOKINGS_API}/check-in?id={{row.id}}`,
          method: "POST",
          successMessage: "{title} is checked in",
        },
      },
    ],
    customButtons: [
      {
        id: "first-free-hour",
        label: "First free hour",
        icon: "i-ph-clock",
        target: {
          type: "page",
          url: `/calendar/${CALENDAR_BOOKINGS_SLUG}?${BOOKINGS_PLAN_PARAM}=next`,
        },
      },
    ],
    propose: {
      param: BOOKINGS_PLAN_PARAM,
      url: `${CALENDAR_BOOKINGS_API}/proposal`,
    },
    sidebar: { sections: ["miniCalendar", "categories", "resources"] },
    toolbar: { print: true, refresh: true },
  });
}
