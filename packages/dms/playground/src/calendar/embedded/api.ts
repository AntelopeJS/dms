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
} from "@antelopejs/interface-dms/base/calendar-types";
import type { CalendarSaveResponse } from "@antelopejs/interface-dms/base/calendar-save";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { eventsFor } from "../query";
import {
  readCalendarQuery,
  readCalendarSaveRequest,
} from "@antelopejs/interface-dms/base/calendar";
import { type CalendarRefusal } from "../save";
import { CalendarStore, type RuleContext } from "../store";
import { timeOf } from "../time";
import { onCallData, seedBookings } from "./data";
import {
  CALENDAR_EMBEDDED_API,
  PageCalendarEmbedded,
  bookingsCalendar,
  roomScheduleModal,
} from "./page";

function overlaps(event: CalendarEvent, other: CalendarEvent): boolean {
  if (!event.end || !other.end || other.id === event.id) return false;
  return (
    Date.parse(event.start) < Date.parse(other.end) &&
    Date.parse(other.start) < Date.parse(event.end)
  );
}

function refuseBooking(
  event: CalendarEvent,
  { events }: RuleContext,
): CalendarRefusal | undefined {
  if (!event.title.trim()) {
    return { message: "Give the booking a title.", field: "title" };
  }
  if (!event.location) {
    return { message: "Pick a room.", field: "location" };
  }
  const taken = events.find(
    (other) => other.location === event.location && overlaps(event, other),
  );
  if (!taken?.end) return undefined;
  return {
    message: `${event.location} is already booked from ${timeOf(taken.start)} to ${timeOf(taken.end)} (${taken.title}).`,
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
