import {
  Context,
  Controller,
  Get,
  JSONBody,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type {
  CalendarData,
  CalendarEvent,
  CalendarSaveResponse,
} from "@antelopejs/interface-dms/base/calendar";
import {
  readCalendarQuery,
  readCalendarSaveRequest,
} from "@antelopejs/interface-dms/base/calendar-route";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { eventsFor } from "../query";
import { type CalendarRefusal } from "../save";
import { CalendarStore, type RuleContext } from "../store";
import {
  endsBeforeStart,
  eventInstants,
  isAllDay,
  overlaps,
  timeOf,
} from "../time";
import { onCallData, seedBookings } from "./data";
import {
  CALENDAR_EMBEDDED_API,
  PageCalendarEmbedded,
  bookingsCalendar,
  roomScheduleModal,
} from "./page";

/** "from 10:00 to 11:30", or "all day". */
function hoursOf(event: CalendarEvent): string {
  if (isAllDay(event)) return "all day";
  const { start, end } = eventInstants(event);
  return `from ${timeOf(start)} to ${timeOf(end)}`;
}

/** Why a booking may not be written: it has a title and a room, it ends after it starts, and no other one holds that room then. */
export function refuseBooking(
  event: CalendarEvent,
  { events }: Pick<RuleContext, "events">,
): CalendarRefusal | undefined {
  if (!event.title.trim()) {
    return { message: "Give the booking a title.", field: "title" };
  }
  if (!event.location) {
    return { message: "Pick a room.", field: "location" };
  }
  if (endsBeforeStart(event)) {
    return { message: "The booking ends before it starts.", field: "end" };
  }
  const taken = events.find(
    (other) =>
      other.id !== event.id &&
      other.location === event.location &&
      overlaps(event, other),
  );
  if (!taken) return undefined;
  return {
    message: `${event.location} is already booked ${hoursOf(taken)} (${taken.title}).`,
    field: "location",
  };
}

const store = new CalendarStore(seedBookings, {
  idPrefix: "room",
  refuse: refuseBooking,
  complete: (event) => ({
    ...event,
    categoryId: event.categoryId ?? "product",
  }),
});

/**
 * The routes of the "Containers" demo: the office's room bookings, shared by
 * the calendars of the grid column, the modal and the drawer. The save refuses
 * a room booked twice at once.
 */
export class CalendarEmbeddedController extends Controller(
  CALENDAR_EMBEDDED_API,
) {
  @AuthUserWithPermission(PageCalendarEmbedded)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): CalendarData {
    const query = readCalendarQuery(ctx.url.searchParams);
    return { events: store.answer(eventsFor(store.events, query)) };
  }

  @Post("save")
  save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(bookingsCalendar.editAction) _user: User,
  ): CalendarSaveResponse {
    return store.save(readCalendarSaveRequest(body));
  }

  /** The save of the modal and drawer calendars, which share the page's `edit`. */
  @Post("header-save")
  saveFromHeader(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(roomScheduleModal.editAction) _user: User,
  ): CalendarSaveResponse {
    return store.save(readCalendarSaveRequest(body));
  }

  /** The IT on-call turns, read-only, computed from the current week on each read. */
  @Get("on-call")
  onCall(): CalendarData {
    return onCallData();
  }

  @Post("reset")
  reset(@AuthUserWithPermission(bookingsCalendar.editAction) _user: User) {
    store.reset();
    return { reset: true };
  }
}
